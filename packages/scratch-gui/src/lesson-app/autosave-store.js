// Keeps the Edit mode autosave in IndexedDB, which (unlike localStorage) has room for
// projects with sounds and costumes.

// Specific enough not to clash with other pages served from the same origin, such as
// other repositories on one github.io domain.
const DB_NAME = 'blockly-lesson-authoring-prototype';
const STORE = 'autosave';
const KEY = 'edit';

const openDb = () => new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(STORE)) {
            request.result.createObjectStore(STORE);
        }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Could not open autosave storage', {cause: request.error}));
    request.onblocked = () => reject(new Error('Autosave storage is open in another tab'));
});

const run = async (mode, fn) => {
    const db = await openDb();
    try {
        return await new Promise((resolve, reject) => {
            const transaction = db.transaction(STORE, mode);
            const request = fn(transaction.objectStore(STORE));
            transaction.oncomplete = () => resolve(request.result);
            transaction.onerror = () => reject(new Error('Autosave storage failed', {cause: transaction.error}));
        });
    } finally {
        db.close();
    }
};

/**
 * @typedef {object} Autosave
 * @property {ArrayBuffer} sb3 The saved project, including its lesson data.
 * @property {number} savedAt When it was saved, in milliseconds since the epoch.
 */

/** @returns {Promise<Autosave|undefined>} The last autosave, if there is one. */
export const loadAutosave = () => run('readonly', store => store.get(KEY));

/**
 * @param {ArrayBuffer} sb3 The project to save.
 * @returns {Promise<number>} When it was saved.
 */
export const writeAutosave = async sb3 => {
    const savedAt = Date.now();
    await run('readwrite', store => store.put({sb3, savedAt}, KEY));
    return savedAt;
};
