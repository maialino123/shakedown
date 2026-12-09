# Northwind Billing overview: product requirements

Source ID prefix: `FIXTURE-PRD`. These are the only authoritative requirements for the overview page. Supported viewports are 1280x800 and 390x844. Anything not stated here is not specified.

### REQ-FIT-001

> Every card and the content inside it must stay within its own container at both supported viewports, and the page must not scroll horizontally at 390px wide.

### REQ-TEXT-002

> Invoice references, amounts and statuses must be fully visible. Shortening them with an ellipsis or cutting them off is not allowed.

### REQ-ACTION-003

> A primary action and its label must not be covered by any other element.

### REQ-CONTRAST-004

> Text that carries information must have a contrast ratio of at least 4.5:1 against its solid background.

### REQ-ERROR-005

> Users must never see raw technical error text such as exception names or property-access messages. A failure is explained in plain language with a Retry action.

### REQ-LINK-006

> Every on-screen payout reference (hexadecimal identifier) must be a link to the reference detail panel.

### REQ-NUMBER-007

> Amounts are shown with grouped digits and two decimals, for example 12,480.50. Amounts of one million or more may use compact notation such as $1.2M or $3.4M.

### REQ-JOURNEY-008

> Choosing a filter with no matching invoices shows an empty state with a Clear filter action. Details opens a panel for that invoice only and Close hides it. If Refresh fails, a plain-language message with a Retry action is shown, and Retry clears the message.
