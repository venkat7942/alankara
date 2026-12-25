# Demo data guide

Sample records let you practice every screen before real goods arrive. They exist only in a **practice shop**: a separate database where the business is marked as a demo. In any other database, or when Shopify or Druthion Books is connected, the app refuses to make them.

![Demo data](img/06-demo-data.png)

## Make a set

1. Open **Settings, Demo data**.
2. Choose how many of each. The numbers that are filled in make the full set of 60 products.
3. Press **Preview demo data**. Nothing is made yet. You see what it would make and what it leaves out.
4. Press **Generate demo data**. The full set took 25 seconds here. You can leave the page and press **Continue** later.
5. Press **View records of** the set to open any record.
6. Open **Inventory, Website** and press **Publish all changes** once. Until then the first page and the menu of the website are empty.

## What you get

60 products in 123 sizes and colors, 8 suppliers, 20 purchase orders, 8 shipments on their way or counted, bills and payments, 30 customers, 40 orders in every state, returns and disputes. The list is in [the sample catalog](product-catalog.md).

- Every sample product is called "Sample", and its picture is a drawing with the word SAMPLE.
- Emails end in `example.com`. Nothing is sent: messages of sample records are cancelled in the queue.
- Orders, bills and payments are spread over the last weeks. History lines keep the real time they were made.

## Play a business day

**Reports, Business readiness, Run business simulation** plays the fifteen situations in [business scenarios](business-scenarios.md) with sample records of its own.

## Remove a set

Press **Remove** beside it, then **Remove sample data**. Only records of that set go.

- If you sold, counted or shipped a sample product together with something of your own, the app names those records and removes nothing until you decide.
- One catalog set can exist at a time. Remove it to make another.
- Results of a simulation stay after its records are gone.

## Start a practice shop

On your own computer, with Node.js 22 and nothing else:

```bash
npm install
```

```bash
npm run dev
```

Then open <http://localhost:3000>. This has its own database and never touches the hosted one. To practice online you would need a second free Supabase project, which needs your yes.
