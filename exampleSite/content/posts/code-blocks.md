+++
title = "Code blocks with a filename"
description = "A fenced block can name the file it comes from, above the language label and the copy button"
date = "2026-02-13"
type = ["posts","post"]
tags = ["hugo", "markdown"]
categories = ["Development"]
[author]
  name = "Hugo Authors"
+++

A code block can say which file it comes from. Give the fence a `title`:

````markdown
```go {title="main.go"}
package main
```
````

The name sits in a tab joined to the top of the block. The language label and
the copy button still appear on hover. On a touch screen, where they always
show, the label gives way to the name. The button copies the code alone:

```go {title="main.go"}
package main

import "fmt"

func main() {
	fmt.Println("Hello, Hugo")
}
```

Without a `title`, the block is as it was:

```go
fmt.Println("Hello, Hugo")
```

## With other options

The title goes with Hugo's own highlighting options, such as line numbers and
highlighted lines:

```toml {title="hugo.toml", linenos=table, hl_lines=[3]}
[markup.highlight]
  codeFences = true
  style      = "modus-vivendi"
```

## A long name

A name too long for the block ends in an ellipsis rather than running under
the controls:

```sh {title="themes/hello-friend-ai/exampleSite/content/posts/a-very-long-path/to-a-script-with-a-long-name.sh"}
hugo server --source exampleSite --themesDir ../..
```

The same file is in both demo sites.
