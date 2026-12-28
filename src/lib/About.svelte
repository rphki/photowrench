<script lang="ts">
  /** The About dialog. No close button: Esc or a click beside it closes it. */
  import { onMount } from "svelte";
  import { asset } from "$app/paths";
  import { platform } from "./api";
  import { currentLang, t } from "./i18n";
  import Licenses from "./Licenses.svelte";
  import photo from "./photo/raphael-kirchner.webp";
  import { sendText } from "./sendText";
  import { app } from "./state.svelte";

  const version = platform.version();
  let dialog: HTMLDialogElement;
  let licenses = $state(false);
  let pressedBeside = false;

  // The legal pages exist in German and English.
  const legal = `https://rphki.com/${currentLang() === "de" ? "de" : "en"}`;

  // The desktop app has no address of its own and recommends the web app as well.
  const recommendation = `${t("recommend.text")}\nhttps://photowrench.rphki.com/`;
  let message = $state("");

  async function recommend() {
    const result = await sendText("PhotoWrench", recommendation);
    // The text itself, to copy it by hand.
    message = { sent: "", copied: t("recommend.copied"), failed: recommendation }[result];
  }

  /** The backdrop belongs to the dialog, so only the position tells the two apart. */
  function beside(e: MouseEvent) {
    const box = dialog.getBoundingClientRect();
    return e.target === dialog && (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom);
  }

  function show(list: boolean) {
    licenses = list;
    // Otherwise a link has the focus, or nothing after a change of the view.
    dialog.focus();
  }

  onMount(() => {
    dialog.showModal();
    dialog.focus();
    // Closing on press would send the click of a touch screen to the view below. Added here because
    // Safari on iOS needs the listener on the element itself, where Svelte does not put it.
    dialog.addEventListener("pointerdown", (e) => (pressedBeside = beside(e)));
    dialog.addEventListener("click", (e) => {
      if (pressedBeside && beside(e)) dialog.close();
    });
  });
</script>

<!-- Links open in the browser. A new one has to be allowed in src-tauri/capabilities/default.json. -->
{#snippet link(url: string, text: string)}
  <a href={url} target="_blank" rel="noopener">{text}</a>
{/snippet}

<!-- The views below listen for keys on the window. -->
<dialog
  bind:this={dialog}
  tabindex="-1"
  class={{ licenses }}
  aria-label={t("menu.about", { app: "PhotoWrench" })}
  onkeydown={(e) => e.stopPropagation()}
  onclose={() => (app.about = false)}
>
  {#if licenses}
    <Licenses onback={() => show(false)} />
  {:else}
    <header>
      <div>
        <h1>PhotoWrench</h1>
        <p class="version">{#await version then v}{t("about.version", { version: v })}{/await}</p>
      </div>
      <img class="icon" src={asset("pwa/icon-192.png")} alt="" draggable="false" />
    </header>
    <!-- The same in every language. -->
    <p lang="en">
      Copyright 2026 Raphael Kirchner<br />
      Licence: Apache-2.0<span class="wide">{" • "}</span><br class="narrow" />Icon &amp; photo: all rights reserved<br />
      Powered by <button onclick={() => show(true)}>open source software</button>
    </p>
    <p>{@render link("https://github.com/rphki/photowrench", "github.com/rphki/photowrench")}</p>
    <p>
      {@render link(`${legal}/impressum.html`, t("legal.imprint"))} •
      {@render link(`${legal}/privacy-photowrench.html`, t("legal.privacy"))}
    </p>
    <p>
      <button onclick={recommend}>{t("recommend.open")}</button> •
      {@render link("https://github.com/rphki/photowrench/issues", t("about.report"))}
    </p>
    <p class="message" role="status">{message}</p>
    <section>
      <img class="photo" src={photo} alt="Raphael Kirchner" draggable="false" />
      <p>{t("about.built")} <br />{t("about.workshops")} {@render link("https://rphki.com", "rphki.com")}</p>
      <p>{t("about.consulting")} <br />{@render link("https://customwebcode.com", "customwebcode.com")}</p>
    </section>
  {/if}
</dialog>

<style>
  dialog {
    --round: 84px;
    box-sizing: border-box;
    width: min(480px, calc(100vw - 32px));
    max-width: none;
    max-height: calc(100dvh - 48px);
    padding: 26px 28px 28px;
    border: 1px solid var(--border);
    border-radius: 14px;
    background: var(--panel);
    color: var(--text);
    font-size: 13px;
    line-height: 1.5;
    overflow: hidden auto;
  }
  dialog.licenses {
    width: min(720px, calc(100vw - 32px));
    height: min(720px, calc(100dvh - 48px));
    padding: 0;
    overflow: hidden;
  }
  dialog::backdrop {
    background: rgba(0, 0, 0, 0.5);
  }
  /* No focus ring in this dialog. */
  dialog,
  dialog :global(:focus-visible) {
    outline: none;
  }
  a:focus-visible,
  p button:focus-visible {
    text-decoration-thickness: 2px;
  }
  header {
    display: flex;
    justify-content: space-between;
  }
  h1 {
    margin: 0;
    font-size: 22px;
    font-weight: 650;
    line-height: 1.3;
  }
  p {
    margin: 12px 0 0;
  }
  .message {
    margin-top: 2px;
    color: var(--muted);
    overflow-wrap: anywhere;
    white-space: pre-line;
    -webkit-user-select: text;
    user-select: text;
  }
  .version {
    margin-top: 2px;
    color: var(--muted);
  }
  /* 18 of the 192 px at each edge of the file are transparent: what is seen is as wide as the photo. */
  .icon {
    --file: calc(var(--round) * 192 / 156);
    flex: none;
    width: var(--file);
    height: var(--file);
    margin: calc(var(--file) * -18 / 192);
    margin-bottom: -32px;
  }
  a,
  p button,
  p button:hover:not(:disabled) {
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent);
    text-decoration: underline;
    text-underline-offset: 3px;
    white-space: nowrap;
  }
  .narrow {
    display: none;
  }
  section {
    position: relative;
    margin-top: 20px;
    padding: 18px calc(var(--round) + 10px) 0 0;
    border-top: 1px solid var(--border);
  }
  section p:first-of-type {
    margin-top: 0;
  }
  .photo {
    position: absolute;
    right: 0;
    bottom: 0;
    width: var(--round);
    height: var(--round);
    border-radius: 50%;
  }
  /* Too narrow for the longest line beside the photo: the text flows around it. */
  @media (max-width: 511px) {
    dialog {
      --round: 76px;
      padding: 18px 16px 20px;
    }
    /* The first line below may be as long as the dialog is wide. */
    .icon {
      margin-bottom: -20px;
    }
    section {
      display: flow-root;
      padding-right: 0;
    }
    section br,
    .wide {
      display: none;
    }
    .narrow {
      display: inline;
    }
    .photo {
      position: static;
      float: right;
      margin: 0 0 6px 12px;
      shape-outside: circle(50%);
    }
  }
</style>
