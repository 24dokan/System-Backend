/**
 * Sales report SQL. Days are Malaysian days (UTC+8). Cancelled orders are left out.
 * Values go in as numbered parameters.
 */
export interface Query { text: string; params: unknown[] }
export interface ReportFilter { from: string; to: string; sellerId?: string; sellerSearch?: string; source?: string }

const LOCAL_DAY = `(o."placedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kuala_Lumpur')::date`;

function base(f: ReportFilter) {
  const params: unknown[] = [f.from, f.to];
  const where = [`o."status" <> 'CANCELLED'`, `${LOCAL_DAY} BETWEEN $1::date AND $2::date`];
  if (f.sellerId) { params.push(f.sellerId); where.push(`o."sellerId" = $${params.length}`); }
  if (f.sellerSearch) { params.push(`%${f.sellerSearch.replace(/[\\%_]/g, '\\$&')}%`); where.push(`o."sellerId" IN (SELECT "id" FROM "Seller" WHERE "name" ILIKE $${params.length})`); }
  if (f.source) { params.push(f.source); where.push(`o."source" = $${params.length}::"OrderSource"`); }
  return { params, where: where.join(' AND ') };
}

export function totals(f: ReportFilter): Query {
  const { params, where } = base(f);
  return {
    params,
    text: `SELECT (SELECT COUNT(*) FROM "Order" o WHERE ${where})::int AS "orders",
      (SELECT COALESCE(SUM(o."totalMinor"),0) FROM "Order" o WHERE ${where})::int AS "revenueMinor",
      (SELECT COALESCE(SUM(i."qty"),0) FROM "OrderItem" i JOIN "Order" o ON o."id" = i."orderId" WHERE ${where})::int AS "units"`,
  };
}

export function perDay(f: ReportFilter): Query {
  const { params, where } = base(f);
  return { params, text: `SELECT to_char(${LOCAL_DAY}, 'YYYY-MM-DD') AS "day", COUNT(*)::int AS "orders", COALESCE(SUM(o."totalMinor"),0)::int AS "revenueMinor" FROM "Order" o WHERE ${where} GROUP BY 1 ORDER BY 1` };
}

export function bySource(f: ReportFilter): Query {
  const { params, where } = base(f);
  return { params, text: `SELECT o."source"::text AS "source", COUNT(*)::int AS "orders", COALESCE(SUM(o."totalMinor"),0)::int AS "revenueMinor" FROM "Order" o WHERE ${where} GROUP BY 1 ORDER BY 3 DESC` };
}

export function topProducts(f: ReportFilter, limit = 10): Query {
  const { params, where } = base(f);
  params.push(limit);
  return {
    params,
    text: `SELECT i."skuCode" AS "code", MAX(i."productName") AS "product", MAX(i."variationLabel") AS "variation",
      SUM(i."qty")::int AS "units", SUM(i."qty" * i."unitPriceMinor")::int AS "revenueMinor"
      FROM "OrderItem" i JOIN "Order" o ON o."id" = i."orderId" WHERE ${where} GROUP BY i."skuCode" ORDER BY 4 DESC, 1 LIMIT $${params.length}`,
  };
}

export function orderRows(f: ReportFilter): Query {
  const { params, where } = base(f);
  return {
    params,
    text: `SELECT o."number", to_char(${LOCAL_DAY}, 'YYYY-MM-DD') AS "day", o."source"::text AS "source", COALESCE(o."externalRef",'') AS "ref", s."name" AS "seller",
      o."customerName", o."status"::text AS "status", o."totalMinor"::int AS "totalMinor"
      FROM "Order" o JOIN "Seller" s ON s."id" = o."sellerId" WHERE ${where} ORDER BY o."number" LIMIT 50000`,
  };
}

/**
 * Every seller's sales in a range, biggest first. Sales = quantity x price of the order lines (shipping and discounts left out).
 * With a category, only lines of products in that category or any category below it count.
 */
export function sellerRanking(f: { from: string; to: string; categoryId?: string }): Query {
  const params: unknown[] = [f.from, f.to];
  let join = '';
  let cte = '';
  if (f.categoryId) {
    params.push(f.categoryId);
    cte = `WITH RECURSIVE tree AS (SELECT "id" FROM "Category" WHERE "id" = $3 UNION ALL SELECT c."id" FROM "Category" c JOIN tree t ON c."parentId" = t."id") `;
    join = `JOIN "Sku" k ON k."id" = i."skuId" JOIN "Product" p ON p."id" = k."productId" AND p."categoryId" IN (SELECT "id" FROM tree)`;
  }
  return {
    params,
    text: `${cte}SELECT s."id" AS "sellerId", s."name" AS "seller", COUNT(DISTINCT o."id")::int AS "orders", SUM(i."qty")::int AS "units",
      SUM(i."qty" * i."unitPriceMinor")::int AS "salesMinor"
      FROM "OrderItem" i JOIN "Order" o ON o."id" = i."orderId" JOIN "Seller" s ON s."id" = o."sellerId" ${join}
      WHERE o."status" <> 'CANCELLED' AND ${LOCAL_DAY} BETWEEN $1::date AND $2::date
      GROUP BY s."id", s."name" ORDER BY 5 DESC, 2`,
  };
}
