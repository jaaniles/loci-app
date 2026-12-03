# Loci color bible

The table defines the approved default dark palette in sRGB. Use these values in code. The [design document](design.md#art-direction) governs the spatial world, and the [visual research](research/visual.md#palette-references) records the sources.

| Role | sRGB | Application |
| --- | --- | --- |
| Map ground | `#1C1B1A` | Leave this warm neutral visible in the gaps between regions. |
| Note surface | `#2B2928` | Use an opaque, matte surface behind note titles, previews and the editor. |
| Region fill, cool | `#353C43` | Use this steel tint as one starting color for a group. |
| Region fill, warm | `#403634` | Use this iron-brown tint as a second starting color. |
| Primary text | `#E8E4DE` | Use for note titles, region names and full note text. |
| Secondary text | `#BEB8B1` | Use for a short preview or a secondary control label. |
| Focus and selection | `#E3A389` | Outline the active target. Give keyboard focus a distinct outer ring if selection remains visible elsewhere. |
| Destructive action | `#F2A59C` | Label **Delete…** and **Empty deletion pile…** on the matte note surface. |
| Authored link | `#94A8BC` | Draw a line with visible endpoints. Cluster boundaries use the region tint. |

## Region variants

Keep the writer's chosen base color with the region when it moves, splits or comes back into view. For a new automatic tint, convert either approved region fill to OKLCH. Rotate hue while holding perceptual lightness and chroma fixed. Convert back to sRGB and round to the nearest channel value. If a color falls outside sRGB, reduce chroma until it fits. For example, rotating the cool fill by +60° gives `#3D3941`. Rotating the warm fill by +180° gives `#303B3D`. These are derivation examples. The approved defaults are the two fills in the table. [CSS Color 4](https://www.w3.org/TR/css-color-4/#specifying-oklab-oklch)

An unnamed board takes one of eight automatic hues, 45° apart, starting from the cool fill. Hash the ID of the board's label to choose one, so the same board keeps its hue across sessions. The label is its largest headline. With no headline, use the lowest note ID. The label's ink uses the board hue at OKLCH lightness 0.84 and chroma 0.065. Other headlines on the board use lightness 0.76 and chroma 0.04. On all eight fills the label ink measures at least 6.7:1 and the section ink at least 5.1:1. A named board keeps its saved fill, and its labels take the hue of that fill.

Use hue for group identity and lightness for relief. Preserve names and recognizable silhouettes when two neighboring hues look alike. Let fog soften the ground and let edges catch the light. Keep the identification of a selected note, an authored link and Limbo legible in grayscale through its outline, endpoints or origin marker.

## Contrast in the rendered scene

On the solid note surface, primary text measures **11.43:1** and secondary text **7.36:1**. Aim for at least 7:1 on reading surfaces. Keep ordinary text at or above 4.5:1 wherever it appears. Keep focus indicators and meaningful link strokes at or above 3:1 against adjacent colors. The link measures 4.57:1 against the cool region fill and 4.78:1 against the warm one. [W3C text contrast](https://www.w3.org/WAI/WCAG22/Techniques/general/G18) · [W3C non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)

Check the brightest ground behind light labels and the least distinct segment of a thread at working zoom. Repeat where lighting, texture or overlapping regions change the background. If a custom tint hides a label, give it an opaque backing. If a thread disappears, add a contrasting edge locally. Preserve the writer's region color.
