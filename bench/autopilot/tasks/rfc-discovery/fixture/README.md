# MailGate

MailGate relays the shop's outgoing mail: order confirmations, invoices and password resets.
The shop hands each mail to MailGate over HTTP; MailGate queues it and sends it on over SMTP.

One instance runs on the host relay-1. The platform team owns it and is on call for it.
