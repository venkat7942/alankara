// Checked in tests against Shopify's published 2026-10 Admin schema.
const MONEY = "{ shopMoney { amount currencyCode } }";
export const CHECK = `query Check { shop { name } locations(first: 50) { nodes { id name isActive } } }`;
export const PRODUCT_SET = `mutation ProductSet($identifier: ProductSetIdentifiers, $input: ProductSetInput!) { productSet(synchronous: true, identifier: $identifier, input: $input) { product { id variants(first: 100) { nodes { id sku inventoryItem { id } } } } userErrors { field message } } }`;
export const PUBLICATIONS = `query Publications { publications(first: 50) { nodes { id channels(first: 5) { nodes { name handle app { title handle } } } } } }`;
export const PUBLISH = `mutation Publish($id: ID!, $input: [PublicationInput!]!) { publishablePublish(id: $id, input: $input) { userErrors { field message } } }`;
export const COLLECTION = `query Collection($handle: String!) { collectionByIdentifier(identifier: { handle: $handle }) { id } }`;
export const COLLECTION_CREATE = `mutation CollectionCreate($collection: CollectionCreateInput!) { collectionCreate(collection: $collection) { collection { id } userErrors { field message } } }`;
export const AVAILABLE = `query Available($id: ID!, $location: ID!) { inventoryItem(id: $id) { inventoryLevel(locationId: $location) { quantities(names: ["available"]) { quantity } } } }`;
export const ACTIVATE = `mutation Activate($item: ID!, $location: ID!, $available: Int!, $key: String!) { inventoryActivate(inventoryItemId: $item, locationId: $location, available: $available) @idempotent(key: $key) { userErrors { field message } } }`;
export const SET_AVAILABLE = `mutation SetAvailable($input: InventorySetQuantitiesInput!, $key: String!) { inventorySetQuantities(input: $input) @idempotent(key: $key) { userErrors { field message code } } }`;
export const ORDER = `query Order($id: ID!) { order(id: $id) {
  id name createdAt updatedAt cancelledAt displayFinancialStatus currencyCode email phone
  subtotalPriceSet ${MONEY} totalDiscountsSet ${MONEY} totalShippingPriceSet ${MONEY} totalTaxSet ${MONEY} totalPriceSet ${MONEY} totalReceivedSet ${MONEY}
  customer { displayName defaultPhoneNumber { phoneNumber } }
  customAttributes { key value } shippingLine { title }
  billingAddress { name address1 address2 city provinceCode zip countryCodeV2 phone }
  shippingAddress { name address1 address2 city provinceCode zip countryCodeV2 phone }
  lineItems(first: 100) { nodes { id sku title variantTitle quantity currentQuantity originalUnitPriceSet ${MONEY} priceAfterAllDiscountsBeforeTaxesSet ${MONEY} taxLines { priceSet ${MONEY} } variant { id } } pageInfo { hasNextPage } }
  transactions(first: 100) { id kind status gateway processedAt errorCode amountSet ${MONEY} paymentDetails { ... on CardPaymentDetails { company } } fees { amount { amount } } }
  refunds(first: 100) { id createdAt totalRefundedSet ${MONEY} }
  returns(first: 50) { nodes { id status returnLineItems(first: 50) { nodes { ... on ReturnLineItem { quantity returnReasonNote fulfillmentLineItem { lineItem { id } } } } } } }
} }`;
export const ORDERS_SINCE = `query OrdersSince($query: String!, $after: String) { orders(first: 100, after: $after, query: $query, sortKey: UPDATED_AT) { nodes { id } pageInfo { hasNextPage endCursor } } }`;
export const FULFILLMENT_ORDERS = `query FulfillmentOrders($id: ID!) { order(id: $id) { fulfillments(first: 50) { id status trackingInfo { number } } fulfillmentOrders(first: 50) { nodes { id status lineItems(first: 100) { nodes { id remainingQuantity lineItem { id } } } } } } }`;
export const FULFILL = `mutation Fulfill($fulfillment: FulfillmentInput!) { fulfillmentCreate(fulfillment: $fulfillment) { fulfillment { id } userErrors { field message } } }`;
export const TRACKING = `mutation Tracking($id: ID!, $tracking: FulfillmentTrackingInput!) { fulfillmentTrackingInfoUpdate(fulfillmentId: $id, trackingInfoInput: $tracking, notifyCustomer: false) { userErrors { field message } } }`;
export const DELIVERED = `mutation Delivered($event: FulfillmentEventInput!) { fulfillmentEventCreate(fulfillmentEvent: $event) { userErrors { field message } } }`;
export const REFUND_PARENTS = `query RefundParents($id: ID!) { order(id: $id) { transactions(first: 100) { id kind status gateway maximumRefundableV2 { amount } } } }`;
export const REFUND = `mutation Refund($input: RefundInput!, $key: String!) { refundCreate(input: $input) @idempotent(key: $key) { refund { id } userErrors { field message } } }`;
export const CANCEL = `mutation Cancel($id: ID!, $note: String) { orderCancel(orderId: $id, reason: STAFF, restock: true, refundMethod: { originalPaymentMethodsRefund: true }, notifyCustomer: true, staffNote: $note) { orderCancelUserErrors { field message } } }`;
export const PAYOUTS = `query Payouts { shopifyPaymentsAccount { payouts(first: 50, reverse: true) { nodes { id status issuedAt net { amount currencyCode } summary { chargesGross { amount } chargesFee { amount } refundsFeeGross { amount } refundsFee { amount } adjustmentsGross { amount } adjustmentsFee { amount } } } } } }`;
export const WEBHOOKS = `query Webhooks { webhookSubscriptions(first: 100) { nodes { id topic uri } } }`;
export const WEBHOOK_CREATE = `mutation WebhookCreate($topic: WebhookSubscriptionTopic!, $uri: String!) { webhookSubscriptionCreate(topic: $topic, webhookSubscription: { uri: $uri, format: JSON }) { userErrors { field message } } }`;
