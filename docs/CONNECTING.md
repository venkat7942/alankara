# Connecting another system

Any system that can send HTTPS requests can use the same API as our own screens. Every request and answer is described in `docs/openapi.json`, which most tools can import. Signed-in staff can read it under Admin, API clients, API reference.

## Get a key

An administrator opens Admin, API clients, Add a client, and chooses:

- **Scopes**: which requests it may send. `orders:read` allows `GET /orders`, `orders:write` allows changes below `/orders`.
- **Roles**: which records it sees, the same as for a person. A client needs both. `supplier-bills:read` with only the `warehouse` role finds no bills.
- **Requests a minute** and an optional last day.

The key starts with `ak_` and is shown once. Keep it in the other system's password store, never in a web page or an email. If it leaks, press Replace key; the old one stops at once.

## Send a request

```bash
curl -H "Authorization: Bearer $ALANKARA_KEY" "https://YOUR-ADDRESS/api/v1/orders?status=picking,packing&page=1"
```

- An answer is `{ "data": ... }`. A list is `{ "data": { "rows": [...], "more": true } }` with up to 50 rows; ask for the next `page` while `more` is true.
- A problem is `{ "error": { "code", "message", "details" } }`. 401: the key is not valid. 403: a scope or role is missing. 404: no such record. 409: not allowed in the current state. 422: something in the request is wrong. 429: too many requests; wait for the seconds in `Retry-After`.
- Money is a whole number of cents or paise (`_minor`). Moments are UTC, such as `2026-12-24T09:30:00.000Z`.
- After a lost connection, look the record up before you send a change again. Where a request takes `idempotency_key`, send the same key again and nothing is done twice.

## What a key can never do

Move or approve money (refunds, payments, bills, credits, labels, approving or cancelling orders, requisitions, shipment costs, landed cost), set a selling price, let a supplier in, or change people, settings and connections. A person does that in the screens. Everything a key does is in the audit history under the client's name.

## Example: ServiceNow

ServiceNow calls us with its own REST Message feature. These steps have not been tried on a real ServiceNow system yet.

1. System Web Services, Outbound, REST Message, New. Name: `Alankara`. Endpoint: `https://YOUR-ADDRESS/api/v1`.
2. HTTP Method, New. Name: `List orders`. Method: `GET`. Endpoint: `https://YOUR-ADDRESS/api/v1/orders`.
3. HTTP Request, HTTP Headers: `Authorization` = `Bearer ak_...`. Limit who can read this record, because it holds the key.
4. HTTP Query Parameters: `status` = `${status}`, `page` = `${page}`.
5. Test. The answer has status 200.

```js
var r = new sn_ws.RESTMessageV2("Alankara", "List orders");
r.setStringParameterNoEscape("status", "picking");
r.setStringParameterNoEscape("page", "1");
var orders = JSON.parse(r.execute().getBody()).data.rows;
```

## The other direction

We do not send our events to other systems yet, except to Shopify and Druthion Books. Until then the other system asks us, for example every few minutes with `GET /orders`.
