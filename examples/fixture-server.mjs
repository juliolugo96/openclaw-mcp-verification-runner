import http from "node:http";

const port = Number.parseInt(process.env.PORT ?? "4173", 10);
let cartCount = 0;

const page = (path) => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>OpenClaw Checkout Fixture</title>
  </head>
  <body>
    <main>
      <nav>
        <a data-testid="cart-link" href="/cart">Cart</a>
        <span data-testid="cart-count">${cartCount}</span>
      </nav>
      <section data-testid="product-grid">
        <h1>Products</h1>
        <button data-testid="add-to-cart" type="button">Add to cart</button>
      </section>
      <a data-testid="checkout-link" href="/checkout">Checkout</a>
      <p>Current path: ${path}</p>
    </main>
    <script>
      document.querySelector("[data-testid='add-to-cart']").addEventListener("click", async () => {
        await fetch("/api/cart", { method: "POST" });
        document.querySelector("[data-testid='cart-count']").textContent = "1";
      });
    </script>
  </body>
</html>`;

const server = http.createServer((request, response) => {
  if (request.method === "POST" && request.url === "/api/cart") {
    cartCount = 1;
    response.writeHead(204);
    response.end();
    return;
  }

  response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  response.end(page(request.url ?? "/"));
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Fixture server listening on http://127.0.0.1:${port}`);
});
