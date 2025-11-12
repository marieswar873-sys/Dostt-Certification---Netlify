import { blobs } from '@netlify/functions';
import fetch from 'node-fetch';

const WATI_BASE = "https://live-server-328913.wati.io/api/v1/sendTemplateMessage";
const WATI_TOKEN = process.env.WATI_TOKEN;
const store = blobs.create('dostt-otps');

function generateOTP() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}
function normalizeIndianPhone(number) {
  let s = String(number).replace(/\D/g, "");
  if (s.length === 10) return "91" + s;
  if (s.length === 12 && s.startsWith("91")) return s;
  return null;
}

export async function handler(event) {
  const { api } = event.queryStringParameters || {};
  let data = {};
  try { data = JSON.parse(event.body || '{}'); } catch {}
  let phoneNumber = normalizeIndianPhone(data.phoneNumber);

  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: "POST only" };
  }
  if (!api) {
    return {
      statusCode: 400,
      body: JSON.stringify({ success: false, message: "Missing API param" }),
    };
  }
  if (!phoneNumber) {
    return {
      statusCode: 400,
      body: JSON.stringify({ success: false, message: "Invalid mobile" }),
    };
  }

  if (api === "send") {
    const otp = generateOTP();
    await store.set(phoneNumber, { otp, expires: Date.now() + 5 * 60 * 1000 }, { contentType: "application/json" });

    const payload = {
      template_name: "dostt_certification_otp",
      broadcast_name: "DOSTT OTP",
      parameters: [{ name: "1", value: otp }],
    };
    const url = `${WATI_BASE}?whatsappNumber=${phoneNumber}`;
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Authorization": WATI_TOKEN,
          "Content-Type": "application/json-patch+json",
        },
        body: JSON.stringify(payload),
      });
      const status = response.status;
      const raw = await response.text();
      let respData;
      try { respData = raw ? JSON.parse(raw) : {}; } catch (err) { respData = {}; }
      if (status === 200 && respData && respData.result) {
        return {
          statusCode: 200,
          body: JSON.stringify({ success: true, message: "OTP sent successfully" }),
        };
      } else {
        return {
          statusCode: 500,
          body: JSON.stringify({ success: false, message: "Failed to send OTP", error: respData }),
        };
      }
    } catch (err) {
      return {
        statusCode: 500,
        body: JSON.stringify({ success: false, message: err.message }),
      };
    }
  }
  // ---- VERIFY OTP ----
  else if (api === "verify") {
    const otp = data.otp;
    const entry = await store.get(phoneNumber, { type: 'json' });
    if (!entry)
      return {
        statusCode: 200,
        body: JSON.stringify({ success: false, message: "OTP not found or expired" }),
      };
    if (Date.now() > entry.expires) {
      await store.delete(phoneNumber);
      return {
        statusCode: 200,
        body: JSON.stringify({ success: false, message: "OTP expired" }),
      };
    }
    if (entry.otp === otp) {
      await store.delete(phoneNumber);
      return {
        statusCode: 200,
        body: JSON.stringify({ success: true, message: "OTP verified successfully" }),
      };
    } else {
      return {
        statusCode: 200,
        body: JSON.stringify({ success: false, message: "Invalid OTP" }),
      };
    }
  } else {
    return {
      statusCode: 400,
      body: JSON.stringify({ success: false, message: "Unsupported API param" }),
    };
  }
}
