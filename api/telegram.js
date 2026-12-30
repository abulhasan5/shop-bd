export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ success: false, message: "Method not allowed" });
  }

  try {
    const { idToken, product, siteOrigin } = req.body || {};

    if (!idToken || !product) {
      return res.status(400).json({
        success: false,
        message: "Missing login or product information"
      });
    }

    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    const channelId =
      process.env.TELEGRAM_CHANNEL_ID ||
      process.env.TELEGRAM_CHAT_ID ||
      "@shopbd_07";
    const firebaseApiKey = process.env.FIREBASE_API_KEY;
    const adminEmail = process.env.ADMIN_EMAIL;

    if (!botToken || !firebaseApiKey || !adminEmail) {
      return res.status(500).json({
        success: false,
        message: "Server configuration is incomplete"
      });
    }

    const authResponse = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${firebaseApiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken })
      }
    );

    const authData = await authResponse.json();
    const user = authData.users && authData.users[0];

    if (
      !authResponse.ok ||
      !user ||
      !user.email ||
      user.email.toLowerCase() !== adminEmail.toLowerCase()
    ) {
      return res.status(403).json({
        success: false,
        message: "Admin access denied"
      });
    }

    if (!product.name || !product.image || !product.price) {
      return res.status(400).json({
        success: false,
        message: "Product information is incomplete"
      });
    }

    const imageUrl = new URL(product.image);
    if (!["http:", "https:"].includes(imageUrl.protocol)) {
      return res.status(400).json({
        success: false,
        message: "Invalid product image URL"
      });
    }

    const escapeHtml = (value) =>
      String(value || "").replace(/[&<>"']/g, (char) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      }[char]));

    const description = String(product.description || "").slice(0, 450);

    let caption =
      `<b>${escapeHtml(product.name)}</b>\n\n` +
      `Price: ৳${escapeHtml(product.price)}\n`;

    if (product.oldPrice) {
      caption += `Old Price: ৳${escapeHtml(product.oldPrice)}\n`;
    }

    if (product.category) {
      caption += `Category: ${escapeHtml(product.category)}\n`;
    }

    if (description) {
      caption += `\n${escapeHtml(description)}\n`;
    }

    caption += `\nShop BD`;

    const telegramData = {
      chat_id: channelId,
      photo: imageUrl.toString(),
      caption: caption.slice(0, 1024),
      parse_mode: "HTML"
    };

    const fallbackUrl =
      siteOrigin && product.id
        ? `${String(siteOrigin).replace(/\/+$/, "")}/?product=${encodeURIComponent(product.id)}`
        : "";
    const rawButtonUrl = product.affiliateUrl || fallbackUrl;

    if (rawButtonUrl) {
      try {
        const link = new URL(rawButtonUrl);
        if (link.protocol === "https:") {
          telegramData.reply_markup = {
            inline_keyboard: [[{ text: "অর্ডার করুন", url: link.toString() }]]
          };
        }
      } catch (_) {
        // Ignore invalid button URL
      }
    }

    const telegramResponse = await fetch(
      `https://api.telegram.org/bot${botToken}/sendPhoto`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(telegramData)
      }
    );

    const telegramResult = await telegramResponse.json();

    if (!telegramResponse.ok || !telegramResult.ok) {
      return res.status(502).json({
        success: false,
        message: "Telegram could not publish the product",
        detail: telegramResult.description || "Telegram API error"
      });
    }

    return res.status(200).json({
      success: true,
      message: "Product posted to Telegram"
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to publish product"
    });
  }
}
