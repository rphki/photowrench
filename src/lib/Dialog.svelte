<script lang="ts">
  /** Renders the in-app dialog of `dialogs` (web app; the desktop app uses native dialogs). */
  import { dialogs } from "./dialogs.svelte";
  import { t } from "./i18n";

  let dialog: HTMLDialogElement | undefined = $state();
  const d = $derived(dialogs.current);

  $effect(() => {
    if (dialogs.current && dialog && !dialog.open) dialog.showModal();
    if (!dialogs.current && dialog?.open) dialog.close();
  });
</script>

<dialog
  bind:this={dialog}
  class={dialogs.current?.kind}
  oncancel={(e) => {
    e.preventDefault();
    dialogs.answer("cancel");
  }}
>
  {#if d}
    <h2>{d.title}</h2>
    <p>{d.text}</p>
    <div class="buttons">
      {#if d.buttons?.cancel}
        <button onclick={() => dialogs.answer("cancel")}>{d.buttons.cancel}</button>
      {/if}
      {#if d.buttons?.no}
        <button onclick={() => dialogs.answer("no")}>{d.buttons.no}</button>
      {/if}
      <!-- svelte-ignore a11y_autofocus -->
      <button class="primary" autofocus onclick={() => dialogs.answer("yes")}>{d.buttons?.yes ?? t("dialog.ok")}</button>
    </div>
  {/if}
</dialog>

<style>
  dialog {
    max-width: min(440px, calc(100vw - 32px));
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--panel);
    color: var(--text);
    padding: 18px 20px 14px;
  }
  dialog::backdrop {
    background: rgba(0, 0, 0, 0.5);
  }
  h2 {
    font-size: 15px;
    margin: 0 0 8px;
  }
  .error h2 {
    color: var(--danger);
  }
  p {
    white-space: pre-line;
    line-height: 1.45;
    margin: 0 0 16px;
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 8px;
  }
  .primary {
    border-color: var(--accent);
  }
</style>
