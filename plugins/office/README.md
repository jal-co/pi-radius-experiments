# Office

Opens Word documents, spreadsheets, slides and CSV files in Files, and lets agents read and write them.

| File | What you can do |
| --- | --- |
| `.docx` | Zoom, find words, show tracked changes and comments, read without page breaks. A page wider than the pane opens fitted to it |
| `.xlsx`, `.ods`, `.xls` | Sort, filter, switch sheets, read comments, show formulas, save a sheet as CSV or JSON |
| `.pptx` | Step through the slides with the arrow keys, zoom, find a slide by its words |
| `.csv`, `.tsv` | Sort and filter |

## Install

It uses packages from npm, and Pi doesn't install those for a plugin in a folder. Once, and again when
`package-lock.json` changes:

```sh
cd plugins/office && npm ci --ignore-scripts
pi-roam plugin install "$PWD"
```

## What a file can't do

A document is drawn in the page, on nobody else's server. Scripts, forms, frames, pictures from the web and unsafe links are
taken out first, and its styles reach nothing outside it. A file that unpacks to more than 128 MB is refused.

## For agents

`jalco__office__doc__read`, `__write_xlsx`, `__write_docx`, `__open` and `__close`. The writers refuse a file that is already
there unless told to overwrite it.

## Where it comes from

A changed copy of Office by [Rui Carmo](https://github.com/rcarmo/pi-roam-plugins), version 0.1.7. What reads, writes and
cleans the files is his. What it looks like is new, made with the kit in `ui/`. Don't run both: they open the same files.
