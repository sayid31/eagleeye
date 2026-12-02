/**
 * Late arrival of the Google Photorealistic 3D tileset for `MapStackController`.
 *
 * Boot no longer awaits the tileset before the splash lifts (DECISIONS
 * 2026-12-02): the controller is built without it and told that one is on
 * the way. While that load is pending the photoreal stack counts as
 * available, so its chip stays pickable; a switch to it waits for the load,
 * then shows the tileset or fails through `setStack`'s normal error path
 * (toast + `map.stack_error` in the Server Log). Mixed into the controller
 * prototype, so `this` is the controller.
 *
 * @module mapStackPhotorealPending
 */
export const photorealPendingMixin = {
  /**
   * Record that the photoreal tileset is loading in the background.
   * @param {Promise<*>} promise - Settles once `attachGoogleTileset` or
   *   `markGoogleTilesetUnavailable` has run for this load.
   * @returns {void}
   */
  setPendingGoogleTileset(promise) {
    this._googleTilesetPending = promise || null;
  },

  /** True while a background tileset load has not settled yet. */
  isGoogleTilesetPending() {
    return !!this._googleTilesetPending && !this.googleTileset;
  },

  /**
   * Hand over the tileset once it has loaded. Refused while the account's
   * premium lock is on (`lockPremium` cleared the tileset for that reason).
   * @param {object|null} tileset
   * @returns {boolean} Whether the controller now owns the tileset.
   */
  attachGoogleTileset(tileset) {
    this._googleTilesetPending = null;
    if (!tileset || this.premiumLockReason) return false;
    this.googleTileset = tileset;
    return true;
  },

  /**
   * The background load failed (or had no route). The photoreal chip turns
   * unavailable, so the change is broadcast for the picker to re-render.
   * @returns {void}
   */
  markGoogleTilesetUnavailable() {
    const wasPending = !!this._googleTilesetPending;
    this._googleTilesetPending = null;
    if (wasPending) this._emitChange(this._isSwitching ? 'switching' : 'ready');
  },

  /**
   * Wait for a pending tileset before a switch to photoreal touches the scene.
   * @param {number} [gen] - Switch generation of the caller.
   * @returns {Promise<boolean>} False when a newer switch started meanwhile.
   * @throws {Error} When no tileset is available after the wait.
   */
  async _awaitPendingGoogleTileset(gen) {
    if (!this.googleTileset && this._googleTilesetPending) {
      await this._googleTilesetPending;
      if (gen != null && gen !== this._switchGen) return false;
    }
    if (!this.googleTileset) throw new Error(this._unavailableReason(this.getStack('photoreal')));
    return true;
  },
};
