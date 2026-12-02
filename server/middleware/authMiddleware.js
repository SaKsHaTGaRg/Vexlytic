import crypto from "crypto";

function getSecret() {
  return process.env.AUTH_SECRET || "dev-secret-change-in-env";
}

function base64urlEncode(str) {
  return Buffer.from(String(str), "utf8").toString("base64url");
}

function base64urlDecode(str) {
  return Buffer.from(String(str), "base64url").toString("utf8");
}

export function signSessionToken(payload, ttlSeconds = 60 * 60 * 24) {
  const exp = Date.now() + Number(ttlSeconds) * 1000;
  const fullPayload = { ...payload, exp };
  const encodedPayload = base64urlEncode(JSON.stringify(fullPayload));
  const signature = crypto
    .createHmac("sha256", getSecret())
    .update(encodedPayload)
    .digest("base64url");

  return {
    token: `${encodedPayload}.${signature}`,
    expiresAt: exp,
  };
}

export function verifySessionToken(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [encodedPayload, signature] = parts;
  const secret = getSecret();
  const expectedSig = crypto
    .createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("base64url");

  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const decodedJson = base64urlDecode(encodedPayload);
    const parsed = JSON.parse(decodedJson);
    if (!parsed.exp || Date.now() > Number(parsed.exp)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : "";

  const session = verifySessionToken(token);
  if (!session) {
    return res.status(401).json({
      error: "Session expired or not signed in. Please sign in again.",
      code: "SESSION_EXPIRED",
    });
  }

  req.user = session;
  return next();
}

export function requireAdmin(req, res, next) {
  if (req.user?.role !== "admin") {
    return res.status(403).json({ error: "Admin access required." });
  }
  return next();
}