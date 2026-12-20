const functions = require("firebase-functions");
const admin = require("firebase-admin");
const nodemailer = require("nodemailer");
const { defineSecret } = require("firebase-functions/params");
const { createHash, randomBytes, timingSafeEqual } = require("crypto");
const cors = require("cors")({ origin: "https://courtchamps.com" });

const TOKEN_TTL_MS = 30 * 60 * 1000;
// One deletion email per address per window, so nobody can flood an inbox.
const RESEND_COOLDOWN_MS = 2 * 60 * 1000;
const EMAIL_MAX_LENGTH = 254;

const hashToken = (token) => createHash("sha256").update(token).digest("hex");

const sameSecret = (a, b) => {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && timingSafeEqual(left, right);
};

const readEmail = (body) =>
  typeof body?.email === "string" &&
  body.email.length <= EMAIL_MAX_LENGTH &&
  !body.email.includes("/")
    ? body.email
    : null;

admin.initializeApp();

// Namecheap Private Email. The password lives in Secret Manager
// (SMTP_PASSWORD_COURTCHAMPS, shared with the Trigger Email extension), never in git.
const smtpPassword = defineSecret("SMTP_PASSWORD_COURTCHAMPS");

const createTransporter = () =>
  nodemailer.createTransport({
    host: "mail.privateemail.com",
    port: 465,
    secure: true,
    auth: {
      user: "info@courtchamps.com",
      pass: smtpPassword.value(),
    },
  });

//Request account deletion
exports.requestAccountDeletion = functions.https.onRequest(
  { secrets: [smtpPassword] },
  async (req, res) => {
  cors(req, res, async () => {
    const email = readEmail(req.body);

    if (!email) {
      return res.status(400).json({ message: "Email is required" });
    }

    try {
      // Check if user exists in Firebase Authentication
      await admin.auth().getUserByEmail(email);

      const tokenRef = admin.firestore().collection("deletionTokens").doc(email);
      const previous = (await tokenRef.get()).data();
      const previousIssuedAt = previous?.expires
        ? previous.expires.toMillis() - TOKEN_TTL_MS
        : 0;
      if (Date.now() - previousIssuedAt < RESEND_COOLDOWN_MS) {
        return res.status(200).json({ message: "Verification email sent" });
      }

      const secureToken = randomBytes(32).toString("hex");

      // Only the hash is stored, so the database never holds a usable link.
      await tokenRef.set({
        secureTokenHash: hashToken(secureToken),
        expires: admin.firestore.Timestamp.fromDate(new Date(Date.now() + TOKEN_TTL_MS)),
      });

      // Send email via Namecheap Private Email
      const mailOptions = {
        from: "info@courtchamps.com",
        to: email,
        subject: "Confirm Your CourtChamps Account Deletion",
        html: `
          <p>Hello,</p>
          <p></p>
          <p>You have requested to delete your CourtChamps account. Please click the link below to proceed:</p>
          <p><a href="https://courtchamps.com/accounts/delete-account?email=${encodeURIComponent(email)}&securetoken=${secureToken}">Confirm Account Deletion</a></p>
          <p></p>
          <p>This link will expire in 30 minutes. If you did not request this, please ignore this email.</p>
          <p></p>
          <p>Best regards,<br>CourtChamps Team</p>
        `,
      };

      await createTransporter().sendMail(mailOptions);

      res.status(200).json({ message: "Verification email sent" });
    } catch (error) {
      console.error("Error:", error);
      res.status(400).json({
        message: error.code === "auth/user-not-found"
          ? "No account found with this email"
          : error.message.includes("SMTP connection failed") ? error.message
          : "Failed to send verification email",
      });
    }
  });
});

// Confirm account deletion (Option 1: users collection uses uid)
exports.confirmAccountDeletion = functions.https.onRequest(async (req, res) => {
  cors(req, res, async () => {
    const email = readEmail(req.body);
    const secureToken = req.body?.secureToken;
    if (!email || typeof secureToken !== "string" || !secureToken) {
      return res.status(400).json({ message: "Invalid or expired token" });
    }

    try {
        const tokenRef = admin.firestore().collection("deletionTokens").doc(email);
        const doc = await tokenRef.get();
        if (!doc.exists) {
        return res.status(400).json({ message: "Invalid or expired token" });
        }

        // Links sent before hashing was added still carry a plain stored token.
        const { secureTokenHash, secureToken: legacyToken, expires } = doc.data();
        const tokenMatches = secureTokenHash
          ? sameSecret(secureTokenHash, hashToken(secureToken))
          : Boolean(legacyToken) && sameSecret(legacyToken, secureToken);
        if (!tokenMatches || !expires || expires.toDate() < new Date()) {
        return res.status(400).json({ message: "Invalid or expired token" });
        }

        // Single use: spend the token before deleting anything.
        await tokenRef.delete();

        // Delete user from Firebase Auth
        const user = await admin.auth().getUserByEmail(email);
        await admin.auth().deleteUser(user.uid);

        // Delete user data from Firestore (assuming users collection uses uid as doc ID)
        await admin.firestore().collection("users").doc(user.uid).delete();

        res.status(200).json({ message: "Account deleted successfully" });
    } catch (error) {
        console.error("Error:", error);
        res.status(400).json({ message: "Failed to delete account" });
    }
  })  
});