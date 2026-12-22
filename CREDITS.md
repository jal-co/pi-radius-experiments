# Credits

## Work included here

| What | Where | From | License |
| --- | --- | --- | --- |
| Components | `ui/src/components/ui`, built into each `kit/` | [shadcn/ui](https://ui.shadcn.com) | MIT |
| Their behaviour | bundled in `kit/kit.js` | [Radix Primitives](https://www.radix-ui.com/primitives), © WorkOS | MIT |
| Icons | bundled in `kit/kit.js` | [Lucide](https://lucide.dev) | ISC |
| Class names | bundled in `kit/kit.js` | [class-variance-authority](https://cva.style), [cn](https://www.npmjs.com/package/cn) | Apache-2.0, MIT |
| Styles | `kit/kit.css` | [Tailwind CSS](https://tailwindcss.com), [tw-animate-css](https://github.com/Wombosvideo/tw-animate-css) | MIT |
| Geist, Geist Mono | `plugins/pierre-theme/fonts` | [Vercel](https://vercel.com/font), packed by [Fontsource](https://fontsource.org) | OFL 1.1 (`fonts/OFL.txt`) |
| Makers' logos | `plugins/pierre-theme/provider-logos.ts` | [models.dev](https://github.com/sst/models.dev) | MIT, text in the file; the marks are their owners' |

## Ideas followed

- **Ask** ports the idea and the tool's shape of [rpiv-ask-user-question](https://github.com/juicesharp/rpiv-mono/tree/main/packages/rpiv-ask-user-question)
  by juicesharp (MIT; no code of it is here), and Pi's own `ctx.ui` prompts.
- **The composer and transcript** follow [T3 Code](https://t3.codes); the palette is the Pierre Dark one of my Rex terminal.
- **Motion, hover and surfaces** follow [Emil Kowalski](https://emilkowal.ski)'s design engineering skills.
- **Command** is my own `rex-linear` terminal command center, for Pi Roam.

## Beside these

My sidebar is a changed copy of [Threads](https://github.com/dbachelder/pi-roam-threads) by Dan Bachelder (MIT). It isn't in
this repository; Command adds "Stuck" and "Ready" to its rows where it is installed.

I also run these, none of them in this repository:

- [Device Link](https://github.com/rolandkakonyi/pi-roam-device-link) and
  [Inline images](https://github.com/rolandkakonyi/pi-roam-inline-image) by Roland Kakonyi, as they are.
- [Context autocompact](https://github.com/andornaut/pi-roam-context-autocompact) by andornaut (MIT), a copy set to run on
  Pi Roam 1.10 and compact earlier.
- [Roam Secrets](https://github.com/haytham818/pi-roam-plugins) by haytham (MIT), a copy with a shorter form that tells
  agents to try 1Password first.

Pi Roam is [Earendil](https://earendil.com)'s. This isn't an official project of theirs, nor of anyone named here.
