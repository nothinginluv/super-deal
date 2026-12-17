import {
  LazadaApiError,
  LazadaProductClient,
  formatCommissionRate,
  formatVnd,
} from "../dist/index.js";

async function main() {
  const client = new LazadaProductClient({
    defaultLocale: "vi-VN",
    defaultCacheTtlHours: 24,
  });

  try {
    // 1. Tra cứu 1 sản phẩm theo ID
    console.log("--- 1. Tra cứu 1 sản phẩm theo ID ---");
    const product = await client.getProductById("3235542573");
    if (product) {
      console.log(`${product.productName}`);
      console.log(`Giá: ${formatVnd(product.price)} | Đã bán 7 ngày: ${product.sales7d}`);
      console.log(
        `Hoa hồng: ${formatVnd(product.commission)} (${formatCommissionRate(
          product.commissionRate
        )}) | Nguồn: ${product.dataSource}`
      );
    }

    // 2. Tra cứu nhiều sản phẩm theo danh sách ID
    console.log("\n--- 2. Tra cứu nhiều sản phẩm ---");
    const multi = await client.getProductsByIds(["3235542573", "3235542574"], {
      offerTypes: [1, 2],
    });
    console.log(`Tìm thấy: ${multi.products.length} sản phẩm`);
    if (multi.notFoundIds.length > 0) {
      console.log("ID không tồn tại:", multi.notFoundIds);
    }
    if (multi.warnings.length > 0) {
      console.log("Cảnh báo:", multi.warnings);
    }

    // 3. Tra cứu từ link rút gọn Lazada (tự bung link trên server)
    console.log("\n--- 3. Tra cứu qua link rút gọn ---");
    const byUrl = await client.getProductByUrl("https://s.lazada.vn/s.nx6wD");
    console.log("Resolved:", byUrl.resolvedLink);
    console.log("Sản phẩm:", byUrl.product?.productName);

    // 4. Chỉ bung link lấy itemId / skuId / originLink
    console.log("\n--- 4. Chỉ bung link (resolve.php) ---");
    const resolved = await client.resolveLink("https://s.lazada.vn/s.nx6wD");
    console.log(resolved);

    // 5. Tra cứu hỗn hợp (ID + link đầy đủ + link rút gọn) & ép làm mới cache
    console.log("\n--- 5. Tra cứu hỗn hợp (Batch) ---");
    const batch = await client.getProductsBatch(
      [
        "3235542573",
        "https://www.lazada.vn/products/pdp-i3235542573-s1286570835.html",
        "https://s.lazada.vn/s.nx6wD",
      ],
      { clearCache: false }
    );
    console.log(
      "Danh sách itemId:",
      batch.products.map((p) => `${p.itemId} (${formatVnd(p.price)})`)
    );
  } catch (err) {
    if (err instanceof LazadaApiError) {
      console.error(`API Error [${err.statusCode}]: ${err.message}`);
    } else {
      console.error("Unexpected error:", err);
    }
  }
}

main();
