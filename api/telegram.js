export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ success: false, message: "Method not allowed" });
  }

  try {
    const { product, siteOrigin } = req.body || {};

    if (!product) {
      return res.status(400).json({
        success: false,
        message: "Missing product information"
      });
    }

    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    const channelId =
      process.env.TELEGRAM_CHANNEL_ID ||
      process.env.TELEGRAM_CHAT_ID ||
      "@shopbd_07";

    if (!botToken) {
      return res.status(500).json({
        success: false,
        message: "Server configuration is incomplete"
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

    const rawDescription = String(product.description || "").trim();
    const shortPreview =
      rawDescription.length > 220
        ? `${rawDescription.slice(0, 217)}...`
        : rawDescription;

    const discountPct =
      product.oldPrice && Number(product.oldPrice) > Number(product.price)
        ? Math.round(
            ((Number(product.oldPrice) - Number(product.price)) /
              Number(product.oldPrice)) *
              100
          )
        : 0;

    let caption = `<b>${escapeHtml(product.name)}</b>\n\nPrice: ৳${escapeHtml(product.price)}`;
    if (product.oldPrice) {
      caption += `  <s>৳${escapeHtml(product.oldPrice)}</s>`;
    }
    if (discountPct > 0) {
      caption += `  (${discountPct}% OFF)`;
    }
    caption += "\n";

    if (product.category) {
      caption += `Category: ${escapeHtml(product.category)}\n`;
    }
    if (shortPreview) {
      caption += `\n${escapeHtml(shortPreview)}\n`;
    }
    caption += "\nShop BD";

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
const photoMessageId = telegramResult.result && telegramResult.result.message_id;

    if (rawDescription.length > 220) {
      const paragraphs = rawDescription
        .split(/\n{2,}|\r\n\r\n/)
        .map((p) => p.trim())
        .filter(Boolean);

      const chunks = [];
      let current = "";
      const maxChunkLen = 3600;

      const pushPieces = (text) => {
        for (let i = 0; i < text.length; i += maxChunkLen) {
          const piece = text.slice(i, i + maxChunkLen);
          if ((current + "\n\n" + piece).trim().length > maxChunkLen && current) {
            chunks.push(current.trim());
            current = piece;
          } else {
            current = current ? `${current}\n\n${piece}` : piece;
          }
        }
      };

      if (paragraphs.length) {
        for (const para of paragraphs) {
          if (para.length > maxChunkLen) {
            if (current) {
              chunks.push(current.trim());
              current = "";
            }
            pushPieces(para);
          } else if ((current + "\n\n" + para).length > maxChunkLen) {
            chunks.push(current.trim());
            current = para;
          } else {
            current = current ? `${current}\n\n${para}` : para;
          }
        }
        if (current) chunks.push(current.trim());
      } else {
        pushPieces(rawDescription);
        if (current) chunks.push(current.trim());
      }

      for (let idx = 0; idx < chunks.length; idx++) {
        const heading =
          chunks.length > 1
            ? `<b>${escapeHtml(product.name)} — Details (${idx + 1}/${chunks.length})</b>\n\n`
            : `<b>${escapeHtml(product.name)} — Full Details</b>\n\n`;

        const msgPayload = {
          chat_id: channelId,
          text: `${heading}${escapeHtml(chunks[idx])}`,
          parse_mode: "HTML",
          disable_web_page_preview: true
        };
        if (photoMessageId) {
          msgPayload.reply_to_message_id = photoMessageId;
        }

        try {
          await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(msgPayload)
          });
        } catch (_) {
          // Ignore follow-up detail errors so main post succeeds
        }
      }
    }
    return res.status(200).json({
      success: true,
      message: "Product posted to Telegram"
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to publish product",
      detail: error && error.message ? error.message : "Unexpected error"
    });
  }
}
