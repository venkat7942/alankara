"use client";
import { useState } from "react";
import { send } from "@/client/send";
import { Text } from "@/components/inputs";

export default function FindOrder({ practice }: { practice: boolean }) {
  const [number, setNumber] = useState(""),
    [email, setEmail] = useState(""),
    [busy, setBusy] = useState(false),
    [sent, setSent] = useState(false),
    [errors, setErrors] = useState<Record<string, string>>({});
  async function find() {
    setBusy(true);
    setSent(false);
    const r = await send("POST", "/site/orders/find", { number, email });
    setBusy(false);
    setSent(r.ok);
    setErrors(
      r.ok
        ? {}
        : r.problems.length
          ? Object.fromEntries(r.problems.map((p) => [p.path, p.message]))
          : { form: r.message },
    );
  }
  return (
    <form
      className="s-small"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void find();
      }}
    >
      <Text
        label="Order number"
        name="number"
        value={number}
        placeholder="SO-00012"
        change={setNumber}
        error={errors.number}
        required
      />
      <Text
        label="Email"
        name="email"
        type="email"
        auto="email"
        value={email}
        change={setEmail}
        error={errors.email}
        required
      />
      <div>
        <button className="btn" disabled={busy}>
          {busy ? "Sending" : "Send me the link"}
        </button>
      </div>
      {errors.form && (
        <p className="error" role="alert">
          {errors.form}
        </p>
      )}
      {sent && (
        <p className="good" role="status">
          If that order exists, a link is on its way to its email address.{" "}
          {practice &&
            "This is a practice shop, so no email is really sent. Open the order from the page after paying."}
        </p>
      )}
    </form>
  );
}
