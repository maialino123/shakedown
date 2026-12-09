---
title: Time and cost
description: What a typical run takes in time, tool calls and model use, and how to bound it.
sidebar:
  order: 2
---

Typical figures from real runs, not guarantees; they depend on the product, the scope you accept and the model:

- **A PR run** usually takes 10–30 minutes from scope lock to report, plus the few minutes of interview before the lock.
- **An explore run** of one feature is similar; a whole-app run takes longer and covers less per feature.
- The tester typically makes 50–150 browser and tool calls. Model cost follows from that: expect roughly the token use of a long coding session, with the verifier on a stronger model only when there are confirmed findings.
- You can set a time budget in the lock; the report records the actual elapsed time and why the run stopped.
