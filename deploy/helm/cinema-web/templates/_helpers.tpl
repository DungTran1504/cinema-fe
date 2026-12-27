{{- define "cinema-web.name" -}}
{{- required "values.name là bắt buộc" .Values.name -}}
{{- end }}

{{- define "cinema-web.selector" -}}
app.kubernetes.io/name: {{ include "cinema-web.name" . }}
{{- end }}

{{- define "cinema-web.labels" -}}
{{ include "cinema-web.selector" . }}
app.kubernetes.io/part-of: cinema-web
app.kubernetes.io/managed-by: {{ .Release.Service }}
{{- end }}
