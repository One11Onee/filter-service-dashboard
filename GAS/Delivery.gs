function dispatchEmailWithFallback_(
  ss,
  toList,
  ccList,
  subject,
  htmlBody,
  tag,
  compactFallbackHtml,
  testTo,
) {
  const global = readConfigMap_(getTargetSpreadsheet_("RED"));
  const config = readConfigMap_(ss);
  for(const settings of [global,config]){
    Domain.check(settings.ENVIRONMENT!=="TEST" && String(settings.MAIL_ENABLED).toUpperCase()!=="FALSE","Mail disabled");
  }
  const testing = !!testTo || mark_(global.MAIL_TEST);
  if (testing) {
    toList = splitEmails_(testTo || global.TEST_RECIPIENT);
    ccList = [];
    Domain.check(toList.length === 1, "Specify one test recipient");
    tag = "TEST";
    subject = "[TEST] " + subject;
    const strip = (html) => html && html.replace(/href="[^"]*"/gi, "");
    htmlBody = strip(htmlBody);
    compactFallbackHtml = strip(compactFallbackHtml);
  }
  Domain.check(toList.length, "No recipient");

  const enableGraph =
    String(config["ENABLE_MS_GRAPH"] ?? "TRUE")
      .trim()
      .toUpperCase() === "TRUE";

  if (enableGraph) {
    try {
      sendViaMsGraph_(toList, ccList, subject, htmlBody);
      health_(tag, "Accepted by Graph");
      return;
    } catch (err) {
      Logger.log(
        `[${tag}] MS Graph failed, falling back to MailApp: ${err.message}`,
      );
      writeAuditLog_(
        ss,
        "SYSTEM",
        "IT",
        "-",
        tag,
        testing ? "TEST_FALLBACK" : "GRAPH_FALLBACK",
        err.message,
        "MS_GRAPH",
        "MAIL_APP",
        "-",
      );
    }
  }

  let fallbackBody = compactFallbackHtml || htmlBody;
  if (
    Utilities.newBlob(fallbackBody).getBytes().length > FALLBACK_MAX_BYTES &&
    compactFallbackHtml
  ) {
    fallbackBody = compactFallbackHtml;
  }

  const mimeSubject =
    "=?UTF-8?B?" +
    Utilities.base64Encode(subject, Utilities.Charset.UTF_8) +
    "?=";
  MailApp.sendEmail({
    to: toList.join(","),
    cc: ccList.join(","),
    subject: mimeSubject,
    htmlBody: fallbackBody,
  });
  health_(tag, "Accepted by MailApp");
}

function sendViaMsGraph_(toList, ccList, subject, htmlBody) {
  const props = PropertiesService.getScriptProperties();
  const tenantId = String(props.getProperty("MS_TENANT_ID") || "").trim();
  const clientId = String(props.getProperty("MS_CLIENT_ID") || "").trim();
  const clientSecret = String(
    props.getProperty("MS_CLIENT_SECRET") || "",
  ).trim();
  const senderEmail = String(props.getProperty("MS_SENDER_EMAIL") || "").trim();

  if (!tenantId || !clientId || !clientSecret || !senderEmail) {
    throw new Error("Missing MS Graph Script Properties");
  }

  const tokenUrl = `https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`;
  const tokenResp = UrlFetchApp.fetch(tokenUrl, {
    method: "post",
    payload: {
      client_id: clientId,
      client_secret: clientSecret,
      scope: "https://graph.microsoft.com/.default",
      grant_type: "client_credentials",
    },
    muteHttpExceptions: true,
  });

  if (tokenResp.getResponseCode() !== 200) {
    throw new Error(
      `Token HTTP ${tokenResp.getResponseCode()}: ${tokenResp.getContentText()}`,
    );
  }

  const accessToken = JSON.parse(tokenResp.getContentText()).access_token;

  // Lightweight E5 developer activity heartbeat (low-frequency read-only Graph calls)
  try {
    UrlFetchApp.fetch(
      `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(senderEmail)}?$select=id,displayName`,
      {
        headers: { Authorization: "Bearer " + accessToken },
        muteHttpExceptions: true,
      },
    );
    UrlFetchApp.fetch(
      "https://graph.microsoft.com/v1.0/organization?$select=id,displayName",
      {
        headers: { Authorization: "Bearer " + accessToken },
        muteHttpExceptions: true,
      },
    );
  } catch (_) {}

  const sendUrl = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(senderEmail)}/sendMail`;

  const payload = {
    message: {
      subject: subject,
      body: {
        contentType: "HTML",
        content: htmlBody,
      },
      toRecipients: toList.map((addr) => ({ emailAddress: { address: addr } })),
      ccRecipients: ccList.map((addr) => ({ emailAddress: { address: addr } })),
    },
    saveToSentItems: true,
  };

  const mailResp = UrlFetchApp.fetch(sendUrl, {
    method: "post",
    contentType: "application/json",
    headers: { Authorization: "Bearer " + accessToken },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  });

  const code = mailResp.getResponseCode();
  if (code !== 202 && code !== 200) {
    throw new Error(
      `Graph sendMail HTTP ${code}: ${mailResp.getContentText()}`,
    );
  }
}

/* ================= Shared Helpers ================= */
