import JSZip from 'jszip';

import blankBackdrop from '!raw-loader!../lib/default-project/cd21514d0531fdffb22204e0ec5ed84a.svg?';

/** The extra file this app adds to an sb3. Scratch ignores files it doesn't know. */
const LESSON_FILE = 'lesson.json';
const LESSON_FORMAT_VERSION = 1;

/**
 * @typedef {object} LessonData
 * @property {string} title The lesson title.
 * @property {string} instructions Instructions shown in the side panel.
 * @property {{[blockId: string]: {deletable?: boolean, editable?: boolean, movable?: boolean}}} blockPermissions
 *     Permissions turned off for each block, keyed by block ID. Scratch doesn't store these,
 *     and sb3 keeps block IDs, so they are restored after every load.
 */

/**
 * @param {Partial<LessonData>} [data] Values to use instead of the defaults.
 * @returns {LessonData} Lesson data with every field filled in.
 */
export const makeLessonData = data => ({
    title: 'Untitled lesson',
    instructions: '',
    blockPermissions: {},
    ...data
});

const BLANK_PROJECT = {
    targets: [{
        isStage: true,
        name: 'Stage',
        variables: {},
        lists: {},
        broadcasts: {},
        blocks: {},
        comments: {},
        currentCostume: 0,
        costumes: [{
            name: 'backdrop1',
            dataFormat: 'svg',
            assetId: 'cd21514d0531fdffb22204e0ec5ed84a',
            md5ext: 'cd21514d0531fdffb22204e0ec5ed84a.svg',
            rotationCenterX: 240,
            rotationCenterY: 180
        }],
        sounds: [],
        volume: 100,
        layerOrder: 0,
        tempo: 60,
        videoTransparency: 50,
        videoState: 'on',
        textToSpeechLanguage: null
    }],
    monitors: [],
    extensions: [],
    meta: {semver: '3.0.0', vm: '0.2.0', agent: ''}
};

/**
 * Builds an sb3 with only a blank stage: no sprites, blocks or sounds.
 * @returns {Promise<ArrayBuffer>} The sb3 file.
 */
export const makeBlankSb3 = () => {
    const zip = new JSZip();
    zip.file('project.json', JSON.stringify(BLANK_PROJECT));
    zip.file('cd21514d0531fdffb22204e0ec5ed84a.svg', blankBackdrop);
    return zip.generateAsync({type: 'arraybuffer'});
};

/**
 * Saves the VM's project as an sb3 with the lesson data added.
 * @param {import('@scratch/scratch-vm')} vm The Scratch VM.
 * @param {LessonData} lesson The lesson data to include.
 * @returns {Promise<ArrayBuffer>} The sb3 file.
 */
export const saveLessonSb3 = async (vm, lesson) => {
    const zip = await JSZip.loadAsync(await vm.saveProjectSb3());
    zip.file(LESSON_FILE, JSON.stringify({version: LESSON_FORMAT_VERSION, ...lesson}, null, 2));
    return zip.generateAsync({
        type: 'arraybuffer',
        compression: 'DEFLATE',
        compressionOptions: {level: 6}
    });
};

/**
 * Reads the lesson data from an sb3.
 * @param {ArrayBuffer} sb3 The sb3 file.
 * @returns {Promise<LessonData|null>} The lesson data, or null for a plain Scratch project.
 */
export const readLessonData = async sb3 => {
    let zip;
    try {
        zip = await JSZip.loadAsync(sb3);
    } catch {
        // Not a zip, e.g. an sb2 or bare project.json. Scratch can still load those.
        return null;
    }
    const file = zip.file(LESSON_FILE);
    if (!file) return null;
    const {version, ...data} = JSON.parse(await file.async('string'));
    if (version !== LESSON_FORMAT_VERSION) {
        throw new Error(`Unsupported lesson format version ${version}`);
    }
    return makeLessonData(data);
};
