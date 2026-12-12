---
title: "Questions nested in other shortcodes"
date: 2026-10-20
---
{{< faq "At the top?" >}}
An answer with a [note](#fn:1).[^1]

[^1]: The top note.
{{< /faq >}}

{{< details summary="First group" >}}
{{< faq "In the first group?" >}}
An answer with a note.[^1]

[^1]: The first group's note.
{{< /faq >}}
{{< /details >}}

{{< details summary="Second group" >}}
{{< faq "In the second group?" >}}
An answer with a note.[^1]

[^1]: The second group's note.
{{< /faq >}}
{{< /details >}}
