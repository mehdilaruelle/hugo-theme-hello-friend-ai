+++
title = "A YouTube video that loads nothing until it is played"
description = "The youtube shortcode serves the thumbnail from the site and asks YouTube for the player only on a click"
date = "2026-02-12"
type = ["posts","post"]
tags = ["hugo", "privacy"]
categories = ["Development"]
[author]
  name = "Hugo Authors"
+++

Hugo's own `youtube` shortcode puts YouTube's player in the page. Every visitor
then loads it from YouTube and Google before playing anything. The theme
replaces it, and the call is the same: `youtube` and the video's id.

{{< youtube 0RKpf3rK57I >}}

The title and the thumbnail above were fetched when the site was built, and
come from this site. Nothing is loaded from YouTube until you click. The player
then comes from `youtube-nocookie.com` and starts at once. Without JavaScript,
or with a click that opens a new tab, the link goes to the video on YouTube.

## A title and a start time

With `title`, the title is your own. With `start="30"`, the video starts 30
seconds in, on YouTube too:

{{< youtube id="0RKpf3rK57I" title="Hugo, from 30 seconds in" start="30" >}}

The same file is in both demo sites.
