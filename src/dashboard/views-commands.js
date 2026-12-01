export function renderShopPreview() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>PATHS — Shop preview</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #0b0d10; color: #e6e9ef; margin: 0; padding: 40px; }
    h1 { color: #c0392b; }
    .card { background: #15181d; border: 1px solid #262b33; border-radius: 12px; padding: 20px; margin: 12px 0; }
    a { color: #e74c3c; }
  </style>
</head>
<body>
  <h1>PATHS Shop Preview</h1>
  <p>Live shop data renders here once the bot is connected.</p>
  <div class="card"><a href="/">← Back to landing</a></div>
</body>
</html>`;
}
