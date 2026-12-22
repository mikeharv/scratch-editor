import * as ScratchBlocks from '@scratch/scratch-blocks';
// The plugin resolves through an alias in webpack.config.js, which ESLint's resolver doesn't read.
import {
    BlockStateIndicators,
    registerLessonAuthoringContextMenuOptions,
    unregisterLessonAuthoringContextMenuOptions
} from '@blockly/plugin-lesson-authoring'; // eslint-disable-line import-x/no-unresolved

// The plugin's context menu items, from its block_state_menu.ts.
const MENU_ITEM_IDS = [
    'lessonBlockDeletable',
    'lessonAllBlocksDeletable',
    'lessonBlockEditable',
    'lessonAllBlocksEditable',
    'lessonBlockMovable',
    'lessonAllBlocksMovable',
    'lessonMakeShadow',
    'lessonMakeShadowsReal',
    'lessonRemoveShadows'
];

/**
 * @param {ScratchBlocks.Block} block A block that is not a shadow.
 * @returns {{deletable?: boolean, editable?: boolean, movable?: boolean}|null} The permissions
 *     turned off on the block, or null if none are.
 */
const readPermissions = block => {
    const permissions = {};
    if (!block.isOwnDeletable()) permissions.deletable = false;
    if (!block.isOwnEditable()) permissions.editable = false;
    if (!block.isOwnMovable()) permissions.movable = false;
    return Object.keys(permissions).length ? permissions : null;
};

/**
 * Connects the lesson-authoring plugin to Scratch's workspace, and keeps block permissions,
 * which Scratch doesn't store, in a table that is saved with the lesson.
 */
export default class LessonBlocks {
    /**
     * @param {object} options Options.
     * @param {function(): object} options.getPermissions Returns the current permissions table.
     * @param {function(object): void} options.onPermissionsChange Called with a new table
     *     after a lesson menu action changes it.
     */
    constructor ({getPermissions, onPermissionsChange}) {
        this.getPermissions = getPermissions;
        this.onPermissionsChange = onPermissionsChange;
        this.workspace = null;
        this.indicators = null;
        this.authoring = false;
    }

    /**
     * Called by the GUI's onWorkspaceInit, each time the blocks workspace is created.
     * @param {ScratchBlocks.WorkspaceSvg} workspace The workspace.
     */
    attach (workspace) {
        this.workspace = workspace;
        this.indicators = new BlockStateIndicators(workspace, {enabled: this.authoring});
        this.applyPermissions();
    }

    /**
     * Switches the authoring tools (context menu items and block state icons) on or off.
     * @param {boolean} authoring True for Edit mode.
     */
    setAuthoring (authoring) {
        if (authoring === this.authoring) return;
        this.authoring = authoring;
        if (authoring) {
            registerLessonAuthoringContextMenuOptions();
            this.wrapMenuCallbacks();
        } else {
            unregisterLessonAuthoringContextMenuOptions();
        }
        this.indicators?.setEnabled(authoring);
    }

    /**
     * Re-applies saved permissions to the blocks on the workspace. Call after the GUI reloads
     * the workspace from the VM (switching sprites, loading a project), which loses them.
     */
    applyPermissions () {
        if (!this.workspace) return;
        const table = this.getPermissions();
        const {Events} = ScratchBlocks;
        // Keep the VM and undo stack out of this: it restores state, it isn't an edit.
        Events.disable();
        try {
            for (const block of this.workspace.getAllBlocks(false)) {
                if (block.isShadow()) continue;
                const permissions = table[block.id] ?? {};
                block.setDeletable(permissions.deletable ?? true);
                block.setMovable(permissions.movable ?? true);
                const editable = permissions.editable ?? true;
                block.setEditable(editable);
                // sb3 doesn't keep the IDs of simple shadows (number and text inputs), so a
                // shadow's editable state is restored from its parent, as the plugin sets it.
                for (const child of block.getChildren(false)) {
                    if (!child.isShadow()) continue;
                    child.getDescendants(false).forEach(shadow => shadow.setEditable(editable));
                }
            }
        } finally {
            Events.enable();
        }
        this.refreshIndicators();
    }

    /**
     * Records the permissions of every block on the workspace. Blocks of other sprites keep
     * their entries, since they aren't on the workspace to read.
     */
    capturePermissions () {
        const table = {...this.getPermissions()};
        for (const block of this.workspace.getAllBlocks(false)) {
            if (block.isShadow()) continue;
            const permissions = readPermissions(block);
            if (permissions) {
                table[block.id] = permissions;
            } else {
                delete table[block.id];
            }
        }
        this.onPermissionsChange(table);
    }

    // Blockly 13 fires no events when a block's permissions change (they were added in v14),
    // so the indicators can't see menu actions. Until Scratch moves to v14, record and
    // redraw after each of the plugin's menu actions instead.
    wrapMenuCallbacks () {
        const {registry} = ScratchBlocks.ContextMenuRegistry;
        for (const id of MENU_ITEM_IDS) {
            const item = registry.getItem(id);
            if (!item) continue;
            const callback = item.callback;
            item.callback = (...args) => {
                callback(...args);
                this.capturePermissions();
                this.refreshIndicators();
            };
        }
    }

    refreshIndicators () {
        if (!this.indicators?.isEnabled()) return;
        this.indicators.setEnabled(false);
        this.indicators.setEnabled(true);
    }
}
