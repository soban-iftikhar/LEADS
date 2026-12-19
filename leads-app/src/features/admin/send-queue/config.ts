import type { ResourceConfig } from "@/lib/admin/resource";

export const sendQueueConfig: ResourceConfig = {
  resource: "queue",
  title: "Send queue",
  sub: "WhatsApp messages sent by hand from your own phone",
  noun: "message",
  columns: [
    { key: "id", label: "Message ID", type: "text", off: true },
    { key: "to", label: "To", type: "text", fixed: true },
    { key: "phone", label: "Number", type: "text" },
    { key: "about", label: "Property", type: "text" },
    { key: "kind", label: "Kind", type: "text" },
    { key: "message", label: "Message", type: "long" },
    { key: "queued", label: "Written", type: "text", off: true },
    { key: "sent", label: "Sent", type: "text", off: true },
    { key: "status", label: "Status", type: "pill", fixed: true },
  ],
  tabs: [
    { value: "all", label: "To send" },
    { value: "sent", label: "Sent" },
  ],
  filters: [
    {
      key: "kind",
      label: "Kind",
      kind: "select",
      options: [
        { value: "first", label: "First message" },
        { value: "answer", label: "Answer" },
        { value: "follow_up", label: "Follow-up" },
        { value: "invite", label: "Seller invite" },
        { value: "live", label: "Message to a seller" },
      ],
    },
  ],
  perms: { run: "sendQueue:send" },
  rowAction: { label: "Mark sent", icon: "check", bulk: true },
  emptyHint: "Messages wait here when WhatsApp sending is set to WhatsApp link, or the Cloud API isn't set up yet.",
};
