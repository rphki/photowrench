<script lang="ts">
  /** Switches between English and the user's language (web app). Shows the language it leads to. */
  import { otherLang, switchLabel, switchLang } from "./i18n";

  const other = $derived(otherLang());
  const label = $derived(switchLabel(other));
</script>

<button lang={other} onclick={() => switchLang(other)} title={label} aria-label={label}>{other.toUpperCase()}</button>

<style>
  button {
    min-width: 44px;
    margin-left: auto;
    padding: 0 10px;
  }
  /* Next to the size of the thumbnails, which phones do not show. */
  @media (min-width: 701px) {
    :global(.slider) + button {
      margin-left: 0;
    }
  }
</style>
