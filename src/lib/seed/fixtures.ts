import type { DemoCustomer, DemoOrder } from "../domain/types";

export const DEMO_CUSTOMERS: DemoCustomer[] = [
  { email: "alex.rivera@example.com", name: "Alex Rivera", shippingAddress: "14 Cedar Lane, Boulder, CO 80302", plan: "plus" },
  { email: "jordan.lee@example.com", name: "Jordan Lee", shippingAddress: "908 Harbor St, Seattle, WA 98101", plan: "standard" },
  { email: "sam.patel@example.com", name: "Sam Patel", shippingAddress: "51 Birch Rd, Austin, TX 78701", plan: "standard" },
  { email: "casey.morgan@example.com", name: "Casey Morgan", shippingAddress: "7 Summit Ave, Denver, CO 80203", plan: "plus" },
];

function daysAgo(n: number): string {
  return new Date(Date.now() - n * 86_400_000).toISOString();
}

export function demoOrders(): DemoOrder[] {
  return [
    { id: "1041", customerEmail: "alex.rivera@example.com", items: [{ sku: "TNT-2P", name: "Ridgeline 2P Tent", qty: 1, price: 289 }], total: 289, status: "delivered", carrier: "UPS", trackingNumber: "1Z999AA10123456784", placedAt: daysAgo(20), refundedAmount: 0 },
    { id: "1042", customerEmail: "jordan.lee@example.com", items: [{ sku: "JKT-RN", name: "Stormline Rain Jacket", qty: 1, price: 149 }], total: 149, status: "shipped", carrier: "USPS", trackingNumber: "9400111899223197428490", placedAt: daysAgo(3), refundedAmount: 0 },
    { id: "1043", customerEmail: "sam.patel@example.com", items: [{ sku: "BPK-40", name: "Trailhead 40L Pack", qty: 1, price: 179 }, { sku: "BTL-1L", name: "Insulated Bottle", qty: 2, price: 24 }], total: 227, status: "delivered", carrier: "UPS", trackingNumber: "1Z999AA10123456785", placedAt: daysAgo(12), refundedAmount: 0 },
    { id: "1044", customerEmail: "casey.morgan@example.com", items: [{ sku: "SLP-20", name: "Alpine 20F Sleeping Bag", qty: 1, price: 219 }], total: 219, status: "processing", placedAt: daysAgo(0.2), refundedAmount: 0 },
    { id: "1045", customerEmail: "alex.rivera@example.com", items: [{ sku: "SCK-MW", name: "Merino Hiking Socks", qty: 3, price: 18 }], total: 54, status: "delivered", carrier: "USPS", trackingNumber: "9400111899223197428491", placedAt: daysAgo(18), refundedAmount: 0 },
    { id: "1046", customerEmail: "jordan.lee@example.com", items: [{ sku: "STV-CMP", name: "Compact Camp Stove", qty: 1, price: 64 }], total: 64, status: "delivered", carrier: "UPS", trackingNumber: "1Z999AA10123456786", placedAt: daysAgo(9), refundedAmount: 0 },
    { id: "1047", customerEmail: "sam.patel@example.com", items: [{ sku: "TNT-4P", name: "Basecamp 4P Tent", qty: 1, price: 649 }], total: 649, status: "delivered", carrier: "UPS", trackingNumber: "1Z999AA10123456787", placedAt: daysAgo(15), refundedAmount: 0 },
    { id: "1048", customerEmail: "casey.morgan@example.com", items: [{ sku: "HDL-300", name: "Trail Headlamp", qty: 1, price: 39 }], total: 39, status: "shipped", carrier: "USPS", trackingNumber: "9400111899223197428492", placedAt: daysAgo(2), refundedAmount: 0 },
  ];
}
