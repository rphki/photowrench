<script lang="ts">
  /** Asks for the subfolder the marked images are moved or copied into. */
  import { onMount } from "svelte";
  import type { TransferMode } from "./platform/types";
  import { app } from "./state.svelte";
  import Icon from "./Icon.svelte";
  import { t, tn } from "./i18n";

  let { mode, onclose }: { mode: TransferMode; onclose: () => void } = $props();

  const LAST = "photowrench.subfolder";
  let name = $state(localStorage.getItem(LAST) ?? "Selection");
  let busy = $state(false);
  let dialog: HTMLDialogElement;
  let input: HTMLInputElement;
  const folders = $derived(app.directories.filter((d) => d.name !== "..").map((d) => d.name));

  onMount(() => {
    dialog.showModal();
    input.select();
  });

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    const folder = name.trim();
    if (!folder || busy) return;
    busy = true;
    const done = await app.transfer(folder, mode);
    busy = false;
    if (!done) return;
    localStorage.setItem(LAST, folder);
    dialog.close();
  }
</script>

<dialog bind:this={dialog} {onclose} aria-labelledby="transfer-title">
  <form onsubmit={submit}>
    <h2 id="transfer-title">{tn(mode === "move" ? "transfer.moveTitle" : "transfer.copyTitle", app.marked.size)}</h2>
    <label for="transfer-folder">{t("transfer.folder")}</label>
    <input id="transfer-folder" bind:this={input} bind:value={name} spellcheck="false" autocomplete="off" />
    {#if folders.length}
      <div class="folders">
        {#each folders as folder (folder)}
          <button type="button" class={{ on: folder === name.trim() }} onclick={() => (name = folder)}
            ><Icon name="folder" size={15} /><span>{folder}</span></button
          >
        {/each}
      </div>
    {/if}
    <p>{folders.includes(name.trim()) ? t("transfer.existing") : t("transfer.new")}</p>
    <div class="buttons">
      <button type="button" onclick={() => dialog.close()}>{t("dialog.cancel")}</button>
      <button class="primary" disabled={!name.trim() || busy}>{t(mode === "move" ? "mark.move" : "mark.copy")}</button>
    </div>
  </form>
</dialog>

<style>
  dialog {
    box-sizing: border-box;
    width: 420px;
    padding: 20px;
    border: 1px solid #45454b;
    border-radius: 16px;
    background: #242427;
    color: var(--text);
    box-shadow: 0 20px 60px #000a;
  }
  dialog::backdrop {
    background: #0008;
  }
  h2 {
    margin: 0 0 16px;
    font-size: 16px;
    font-weight: 600;
  }
  label {
    display: block;
    margin-bottom: 6px;
    color: var(--muted);
  }
  input {
    width: 100%;
  }
  .folders {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    max-height: 132px;
    margin-top: 10px;
    overflow-y: auto;
  }
  .folders button {
    display: flex;
    align-items: center;
    gap: 6px;
    max-width: 100%;
    height: 30px;
    padding: 0 10px;
  }
  .folders span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .folders .on {
    border-color: var(--accent);
  }
  p {
    margin: 12px 0 18px;
    color: var(--muted);
  }
  .buttons {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
  .buttons button {
    height: 36px;
    padding: 0 16px;
    border-radius: 9px;
    font-size: 14px;
  }
</style>
