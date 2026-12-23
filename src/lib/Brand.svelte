<script lang="ts">
  /** App icon and name at the left of the header. */
  import { asset } from "$app/paths";
</script>

<div class="brand">
  <img src={asset("pwa/header-icon.png")} alt="" draggable="false" />
  <h1><span>Photo</span>Wrench</h1>
</div>

<style>
  .brand {
    display: flex;
    flex: none;
    align-items: center;
    gap: 10px;
  }
  img {
    width: 44px;
    height: 44px;
  }
  h1 {
    margin: 0;
    font-size: 24px;
    font-weight: 700;
    line-height: 1;
    letter-spacing: -0.02em;
  }
  span {
    color: var(--accent);
  }
  @media (max-width: 700px) {
    h1 {
      font-size: 22px;
    }
  }
  @media (max-width: 380px) {
    h1 {
      font-size: 19px;
    }
  }
</style>
