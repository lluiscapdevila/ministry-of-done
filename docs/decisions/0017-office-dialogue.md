# 0017 · Put the clerks in charge of the conversation

Accepted locally. Extends [office handoffs](0009-office-handoffs.md) and
[the jury desk](0016-jury-desk.md).

Visitors had to look away from the handoff to read the main dialogue on the
form. The map now shares a frame with the speaking clerk. The compact paper
still contains the paperwork, deadlines and application actions.

A portrait reuses the office sprite and station colors. Talk and Back change
only the local line. Matching reads preserve the aside. A new line, a different
application or a hidden dialogue clears the selection. No additional event,
storage key, timer, sound or model call is needed.

Handoff bubbles are at least 16 pixels. On narrow maps the sender speaks above
the clerks and the reply appears below. The final doorway uses the same split
to keep the reply inside the right wall. The animation lasts up to 5.6 seconds.
A new file location still interrupts it immediately. With reduced motion the
portrait and main lines remain available without requiring movement.
