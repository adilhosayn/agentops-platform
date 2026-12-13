/** Seeded sample knowledge for the demo workspace. Fictional company. */
export interface SeedDocument {
  title: string;
  content: string;
  /** Knowledge base version the doc first appears in (used to backfill history). */
  version: 1 | 2 | 3;
}

export const SEED_DOCUMENTS: SeedDocument[] = [
  {
    title: "Shipping Policy",
    version: 1,
    content: `# Shipping Policy

## Processing time
Orders placed before 2 pm Pacific time on a business day are processed the same day. Orders placed after that are processed the next business day.

## Delivery times
Standard shipping takes 3 to 5 business days within the continental United States. Expedited shipping takes 2 business days. Overnight shipping is delivered the next business day when ordered before 12 pm Pacific time.

## Shipping costs
Standard shipping is free on orders over $75. Below $75, standard shipping costs $6.95. Expedited shipping costs $14.95 and overnight shipping costs $29.95.

## International shipping
We ship to Canada and the United Kingdom. International orders take 7 to 14 business days. Customs duties and import taxes are paid by the customer on delivery.

## Tracking
A tracking number is emailed as soon as the order ships. Our carriers are UPS and USPS. Tracking can take up to 24 hours to show the first scan.`,
  },
  {
    title: "Returns and Refunds Policy",
    version: 1,
    content: `# Returns and Refunds Policy

## Return window
Unused items in original condition can be returned within 30 days of delivery for a full refund. Items marked final sale cannot be returned.

## Defective or damaged items
If an item arrives damaged or defective, contact us within 30 days of delivery. We provide a free prepaid return label and refund the full amount including original shipping.

## Return shipping
For non defective returns, a return label costs $5.95, which is deducted from the refund. Northwind Plus members get free return shipping on every order.

## Refund timing
Refunds are issued to the original payment method within 2 business days of the return being received at our warehouse. Banks typically take 5 to 10 business days to show the refund on a statement.

## Refund approvals
Every refund is reviewed by a member of the support team before it is issued. Refunds over $500 require a manager and cannot be issued through chat.`,
  },
  {
    title: "Account and Login Help",
    version: 1,
    content: `# Account and Login Help

## Resetting your password
Select Forgot password on the sign in page and enter your account email. We send a reset link that expires after 30 minutes. If the email does not arrive, check your spam folder.

## Changing your email or shipping address
You can ask support to update the email address, name or default shipping address on your account. For your security, account changes are verified by our team before they take effect.

## Two factor authentication
Two factor authentication can be turned on under Account settings, Security. We support authenticator apps and SMS codes.

## Closing your account
To close your account, contact support. Order history is retained for 7 years for tax purposes.`,
  },
  {
    title: "Product Care and Warranty",
    version: 2,
    content: `# Product Care and Warranty

## Warranty coverage
Tents, backpacks and sleeping bags carry a two year warranty against manufacturing defects. Apparel carries a one year warranty. The warranty does not cover normal wear, misuse or accidental damage.

## Making a warranty claim
Send photos of the defect and your order number to support. Approved claims receive a repair, replacement or store credit.

## Caring for waterproof jackets
Wash waterproof jackets on a gentle cycle with a technical cleaner and tumble dry on low heat to restore the water repellent finish. Do not use fabric softener.

## Tent care
Always dry your tent completely before storing it to prevent mildew. Store it loosely in a cool dry place rather than in its compression sack.`,
  },
  {
    title: "Northwind Plus Membership",
    version: 3,
    content: `# Northwind Plus Membership

## Price
Northwind Plus costs $49 per year and renews automatically. You can cancel anytime from Account settings and keep benefits until the end of the paid year.

## Benefits
Members get free expedited shipping on every order, free return shipping, early access to sales, and 10 percent back in store credit on full price purchases.

## Membership refunds
If you cancel within 14 days of joining and have not used any benefits, the membership fee is refunded in full.`,
  },
  {
    title: "Order Changes and Cancellations",
    version: 3,
    content: `# Order Changes and Cancellations

## Changing an order
Orders can be changed or cancelled within 1 hour of being placed, as long as they have not started processing. Contact support with your order number.

## After an order ships
Once an order has shipped it cannot be cancelled. You can refuse the delivery or return the items under the returns policy.

## Price adjustments
If an item you bought drops in price within 14 days of purchase, we refund the difference once per item.`,
  },
];
