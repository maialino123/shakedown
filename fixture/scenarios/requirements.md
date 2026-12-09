# Local expense requests

These requirements apply at both 1280×800 and 390×844. All data is local to the current page and is discarded on reload. No request is sent and no navigation occurs when submitting.

- A request has a nonempty description and an amount in increments of 0.01, from 0.01 through 10000.00 inclusive. Invalid details show an error and cannot proceed.
- An editor may proceed from details to review. Back returns to the editable details with values preserved. Proceeding again validates the current values, and review and confirmation show those current values.
- A viewer may inspect records but cannot enter or confirm the request flow, including through a direct review entry. Changing to viewer during review also prevents confirmation.
- A simulated failure creates no record and presents a retry. Retry clears the error, returns to review and allows confirmation.
- Confirmation shows a pending state until completion. Additional confirmation attempts during pending do not create further records. Completion creates exactly one record and displays its details.
- Records start empty and display three per page. The count is accurate and every record is reachable using pagination.
