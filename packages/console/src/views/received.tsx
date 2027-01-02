"use client";

import type { Payment } from "@livepeer/api-client";
import { Button, Sheet } from "@livepeer/ui";
import { useState } from "react";

import { moment, usd } from "../components/format";
import { Panel, Status } from "../components/parts";
import { Table } from "../components/table";
import { When } from "../components/when";
import { useOperatorCan } from "../shell/role";

export interface ReceivedProps {
  payments: Payment[];
  refund: (id: string) => Promise<Payment | null>;
}

/** What customers paid: the payments that failed, then every payment with its invoice, and refunds. */
export function Received({ payments: initialPayments, refund }: ReceivedProps) {
  const can = useOperatorCan();
  const [payments, setPayments] = useState(initialPayments);
  const [refunding, setRefunding] = useState<Payment | null>(null);
  const failed = payments.filter((payment) => payment.status === "failed");
  return (
    <>
      {failed.length > 0 ? (
        <Panel title="Failed payments" description="These customers' plans weren't renewed. Suspend them, or add to their balance while they sort it out.">
          <Table
            caption="Failed payments"
            rows={failed}
            rowKey={(payment) => payment.id}
            empty=""
            columns={[
              { key: "user", header: "Customer", sort: (payment) => payment.user_name, cell: (payment) => payment.user_name },
              { key: "what", header: "For", sort: (payment) => payment.description, cell: (payment) => payment.description },
              { key: "amount", header: "Amount", sort: (payment) => Number(payment.amount.amount), cell: (payment) => usd(payment.amount.amount), mono: true, align: "right" },
              { key: "when", header: "Attempted", sort: (payment) => moment(payment.created_at), cell: (payment) => <When at={payment.created_at} />, mono: true, align: "right" },
            ]}
          />
        </Panel>
      ) : null}

      <Panel title="Payments and invoices">
        <Table
          caption="Payments"
          rows={payments}
          rowKey={(payment) => payment.id}
          empty="No payments yet."
          columns={[
            { key: "user", header: "Customer", sort: (payment) => payment.user_name, cell: (payment) => payment.user_name },
            { key: "what", header: "For", sort: (payment) => payment.description, cell: (payment) => payment.description, wide: true },
            { key: "status", header: "Status", sort: (payment) => payment.status, cell: (payment) => <Status value={payment.status} /> },
            { key: "invoice", header: "Invoice", sort: (payment) => payment.invoice_id, cell: (payment) => payment.invoice_id ?? "—", code: true, wide: true },
            { key: "amount", header: "Amount", sort: (payment) => Number(payment.amount.amount), cell: (payment) => usd(payment.amount.amount), mono: true, align: "right" },
            { key: "when", header: "Date", sort: (payment) => moment(payment.created_at), cell: (payment) => <When at={payment.created_at} />, mono: true, align: "right", wide: true },
            ...(can("adjust_account") ? [{ key: "act", header: "", align: "right" as const, cell: (payment: Payment) => (payment.status === "paid" ? <Button size="sm" variant="ghost" onClick={() => setRefunding(payment)}>Refund</Button> : null) }] : []),
          ]}
        />
      </Panel>

      <Sheet
        open={refunding !== null}
        onOpenChange={(open) => !open && setRefunding(null)}
        title={`Refund ${refunding ? usd(refunding.amount.amount) : ""} to ${refunding?.user_name ?? ""}?`}
        description="The full amount goes back to their card. This can't be undone."
      >
        <div className="flex gap-2">
          <Button className="flex-1" onClick={() => setRefunding(null)}>Cancel</Button>
          <Button
            variant="destructive" className="flex-1"
            onClick={async () => {
              const result = refunding ? await refund(refunding.id) : null;
              if (result) setPayments((current) => current.map((payment) => (payment.id === result.id ? result : payment)));
              setRefunding(null);
            }}
          >
            Refund
          </Button>
        </div>
      </Sheet>
    </>
  );
}
