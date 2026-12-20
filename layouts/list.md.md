{{- partial "md/warn-url.html" . -}}
{{- /* Children listed whole, not one pager at a time: pagination is a reading
       aid for a screen. Taxonomies by title, as in list.html. */ -}}
{{- $children := .Pages -}}
{{- if eq .Kind "taxonomy" -}}{{- $children = partial "list-pages.html" . -}}{{- end -}}
{{- $children = partial "md/pages.html" $children -}}
{{- $desc := cond (and (not (partial "page-description.html" .)) .Summary) "" (partial "description.html" .) -}}
{{ partial "md/header.html" (dict "page" . "title" (partial "title.html" .) "desc" $desc) }}
{{- partial "md/list.html" (dict "heading" (partialCached "i18n.html" (dict "key" "contents" "fallback" "Contents") "contents" "Contents") "pages" $children) }}
{{- with .Params.llmsNote }}
{{ partial "flatten.html" . | safeHTML }}
{{ end }}
{{ partial "md/canonical.html" . }}
