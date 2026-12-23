import React from 'react';
import bindAll from 'lodash.bindall';

import GUI from '../containers/gui.jsx';
import {AppStateProviderHOC} from '../lib/app-state-provider-hoc.jsx';
import {EditorState} from '../lib/editor-state';
import {HIGH_CONTRAST_MODE} from '../lib/settings/color-mode';
import {setColorMode} from '../reducers/settings';

import {loadAutosave, writeAutosave} from './autosave-store';
import InstructionsEditor from './instructions-editor.jsx';
import LessonBlocks from './lesson-blocks';
import Markdown from './markdown.jsx';
import {makeBlankSb3, makeLessonData, readLessonData, saveLessonSb3} from './lesson-project';

import styles from './app.css';

const WrappedGui = AppStateProviderHOC(GUI);

const MODES = {
    edit: {
        label: 'Edit',
        description: 'Author the lesson. Adds lesson tools to block menus and saves automatically.'
    },
    preview: {
        label: 'Preview',
        description: 'Show the lesson as a student sees it. Changes aren’t saved.'
    }
};

/** The questions the confirmation dialog can ask, by key. */
const CONFIRMATIONS = {
    resetEdit: {
        title: 'Reset to a blank project?',
        message: 'This replaces the project with a blank one: no sprites, blocks or sounds. ' +
            'The title and instructions are kept. This can’t be undone.',
        confirm: 'Reset'
    },
    resetPreview: {
        title: 'Discard Preview changes?',
        message: 'This discards your changes since entering Preview and restores the ' +
            'last version saved in Edit mode.',
        confirm: 'Reset'
    },
    leavePreview: {
        title: 'Discard Preview changes?',
        message: 'The project has changed since you entered Preview. Going back to Edit ' +
            'discards those changes and restores the last version saved in Edit mode.',
        cancel: 'Keep previewing',
        confirm: 'Discard and edit'
    }
};

const AUTOSAVE_DELAY_MS = 1500;

const formatElapsed = (savedAt, now) => {
    const seconds = Math.max(0, Math.round((now - savedAt) / 1000));
    if (seconds < 45) return 'just now';
    const minutes = Math.round(seconds / 60);
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours} hr ago`;
    return new Date(savedAt).toLocaleDateString();
};

const fileBaseName = name => name.replace(/\.[^.]+$/, '');

class LessonApp extends React.Component {
    constructor (props) {
        super(props);
        bindAll(this, [
            'handleVmInit',
            'handleProjectLoaded',
            'handleWorkspaceInit',
            'handleWorkspaceLoaded',
            'handleProjectChanged',
            'handleTitleChange',
            'handleInstructionsChange',
            'handleModeChange',
            'handleTogglePanel',
            'handleUploadClick',
            'handleFileChosen',
            'handleDownload',
            'handleResetClick',
            'handleConfirm',
            'handleConfirmCancel',
            'handleDialogClose',
            'save'
        ]);
        this.editorState = new EditorState({});
        // Scratch's high-contrast block colours, as used in the Raspberry Pi Foundation's editor.
        this.editorState.dispatch(setColorMode(HIGH_CONTRAST_MODE));
        this.vm = null;
        this.loading = true;
        this.saveTimer = null;
        this.fileInput = React.createRef();
        this.confirmDialog = React.createRef();
        // Whether the project has changed since entering Preview.
        this.previewChanged = false;
        this.lesson = makeLessonData();
        this.lessonBlocks = new LessonBlocks({
            getPermissions: () => this.lesson.blockPermissions,
            onPermissionsChange: blockPermissions => this.updateLesson({blockPermissions})
        });
        this.state = {
            mode: 'edit',
            lesson: this.lesson,
            panelOpen: true,
            confirming: null, // a key of CONFIRMATIONS while the dialog is open
            saveStatus: 'loading', // loading | saved | dirty | saving | error
            savedAt: null,
            now: Date.now()
        };
    }

    componentDidMount () {
        this.lessonBlocks.setAuthoring(true);
        this.clock = setInterval(() => this.setState({now: Date.now()}), 10 * 1000);
    }

    componentWillUnmount () {
        clearInterval(this.clock);
        clearTimeout(this.saveTimer);
        this.vm?.off('PROJECT_CHANGED', this.handleProjectChanged);
    }

    // GUI hooks

    handleVmInit (vm) {
        this.vm = vm;
        vm.on('PROJECT_CHANGED', this.handleProjectChanged);
    }

    async handleProjectLoaded () {
        // The GUI has loaded its default project. Replace it with the autosave, or a blank one.
        const autosave = await loadAutosave();
        if (autosave) {
            await this.loadSb3(autosave.sb3);
            this.setState({saveStatus: 'saved', savedAt: autosave.savedAt});
        } else {
            await this.loadSb3(await makeBlankSb3());
            await this.save();
        }
    }

    handleWorkspaceInit (workspace) {
        this.lessonBlocks.attach(workspace);
    }

    handleWorkspaceLoaded () {
        this.lessonBlocks.applyPermissions();
    }

    handleProjectChanged () {
        if (this.loading) return;
        if (this.state.mode === 'preview') {
            this.previewChanged = true;
        } else {
            this.markDirty();
        }
    }

    // Project and lesson state

    updateLesson (changes) {
        this.lesson = {...this.lesson, ...changes};
        this.setState({lesson: this.lesson});
        this.markDirty();
    }

    markDirty () {
        if (this.state.mode !== 'edit') return;
        this.setState({saveStatus: 'dirty'});
        clearTimeout(this.saveTimer);
        this.saveTimer = setTimeout(this.save, AUTOSAVE_DELAY_MS);
    }

    async loadSb3 (sb3, fallbackTitle) {
        this.loading = true;
        try {
            const lesson = await readLessonData(sb3);
            this.lesson = lesson ?? makeLessonData({
                title: fallbackTitle ?? this.lesson.title,
                instructions: this.lesson.instructions
            });
            this.setState({lesson: this.lesson});
            // The workspace reloads during this, and handleWorkspaceLoaded applies the
            // permissions in this.lesson.
            await this.vm.loadProject(sb3);
        } finally {
            // The VM reports changes from the load itself after loadProject resolves.
            setTimeout(() => {
                this.loading = false;
            }, 500);
        }
    }

    /**
     * @returns {import('./lesson-project').LessonData} The lesson data, with permissions dropped for blocks that no
     *     longer exist.
     */
    lessonToSave () {
        const blockIds = new Set();
        for (const target of this.vm.runtime.targets) {
            if (!target.isOriginal) continue;
            Object.keys(target.blocks._blocks).forEach(id => blockIds.add(id));
        }
        const blockPermissions = Object.fromEntries(
            Object.entries(this.lesson.blockPermissions).filter(([id]) => blockIds.has(id))
        );
        return {...this.lesson, blockPermissions};
    }

    async save () {
        clearTimeout(this.saveTimer);
        this.saveTimer = null;
        this.setState({saveStatus: 'saving'});
        try {
            const savedAt = await writeAutosave(await saveLessonSb3(this.vm, this.lessonToSave()));
            this.setState({saveStatus: 'saved', savedAt, now: Date.now()});
        } catch (error) {
            console.error('Autosave failed', error); // eslint-disable-line no-console
            this.setState({saveStatus: 'error'});
        }
    }

    async restoreAutosave () {
        const autosave = await loadAutosave();
        await this.loadSb3(autosave ? autosave.sb3 : await makeBlankSb3());
        this.previewChanged = false;
    }

    // Header

    handleTitleChange (event) {
        this.updateLesson({title: event.target.value});
    }

    handleInstructionsChange (instructions) {
        this.updateLesson({instructions});
    }

    async handleModeChange (mode) {
        if (mode === this.state.mode) return;
        if (mode === 'preview') {
            if (this.saveTimer || this.state.saveStatus === 'dirty') await this.save();
            this.lessonBlocks.setAuthoring(false);
            this.previewChanged = false;
            this.setState({mode});
        } else if (this.previewChanged) {
            this.confirm('leavePreview');
        } else {
            await this.enterEdit();
        }
    }

    async enterEdit () {
        // Preview changes are thrown away: Edit picks up where it was last saved.
        this.setState({mode: 'edit'});
        this.lessonBlocks.setAuthoring(true);
        await this.restoreAutosave();
    }

    handleTogglePanel () {
        this.setState(state => ({panelOpen: !state.panelOpen}));
        // Scratch sizes the workspace and stage from window resize events.
        requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    }

    handleUploadClick () {
        this.fileInput.current.click();
    }

    async handleFileChosen (event) {
        const file = event.target.files[0];
        event.target.value = '';
        if (!file) return;
        try {
            await this.loadSb3(await file.arrayBuffer(), fileBaseName(file.name));
            this.markDirty();
        } catch (error) {
            console.error('Could not load project', error); // eslint-disable-line no-console
            alert(`Couldn’t open ${file.name}: ${error.message}`); // eslint-disable-line no-alert
        }
    }

    async handleDownload () {
        const sb3 = await saveLessonSb3(this.vm, this.lessonToSave());
        const url = URL.createObjectURL(new Blob([sb3], {type: 'application/x.scratch.sb3'}));
        const link = document.createElement('a');
        link.href = url;
        link.download = `${this.lesson.title.trim() || 'lesson'}.sb3`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    handleResetClick () {
        this.confirm(this.state.mode === 'edit' ? 'resetEdit' : 'resetPreview');
    }

    /**
     * Opens the confirmation dialog.
     * @param {string} confirming A key of CONFIRMATIONS.
     */
    confirm (confirming) {
        this.setState({confirming}, () => this.confirmDialog.current.showModal());
    }

    handleConfirmCancel () {
        this.confirmDialog.current.close();
    }

    // Also runs when Escape closes the dialog.
    handleDialogClose () {
        this.setState({confirming: null});
    }

    async handleConfirm () {
        const {confirming} = this.state;
        this.confirmDialog.current.close();
        if (confirming === 'resetEdit') {
            const {title, instructions} = this.lesson;
            this.lesson = makeLessonData({title, instructions});
            await this.loadSb3(await makeBlankSb3());
            await this.save();
        } else if (confirming === 'resetPreview') {
            await this.restoreAutosave();
        } else if (confirming === 'leavePreview') {
            await this.enterEdit();
        }
    }

    // Rendering

    renderSaveStatus () {
        const {mode, saveStatus, savedAt, now} = this.state;
        if (mode === 'preview') {
            return (
                <span
                    className={styles.saveStatus}
                    title={'Preview never saves, so you can demonstrate freely without ' +
                        'changing the lesson. Switching back to Edit, or Reset, restores ' +
                        'the last version saved in Edit mode.'}
                >
                    {'Not saving in Preview'}
                </span>
            );
        }
        const text = {
            loading: 'Loading…',
            dirty: 'Unsaved changes',
            saving: 'Saving…',
            error: 'Autosave failed',
            saved: savedAt ? `Saved ${formatElapsed(savedAt, now)}` : 'Saved'
        }[saveStatus];
        return (
            <span
                className={styles.saveStatus}
                title={savedAt ? `Last saved ${new Date(savedAt).toLocaleString()}` : null}
            >
                {text}
            </span>
        );
    }

    renderConfirmation () {
        const confirmation = CONFIRMATIONS[this.state.confirming];
        return (
            <dialog
                aria-describedby="confirm-message"
                aria-labelledby="confirm-title"
                className={styles.dialog}
                ref={this.confirmDialog}
                onClose={this.handleDialogClose}
            >
                {confirmation ? (
                    <React.Fragment>
                        <h2 id="confirm-title">{confirmation.title}</h2>
                        <p id="confirm-message">{confirmation.message}</p>
                        <div className={styles.dialogActions}>
                            <button
                                autoFocus
                                onClick={this.handleConfirmCancel}
                            >
                                {confirmation.cancel ?? 'Cancel'}
                            </button>
                            <button
                                className={styles.danger}
                                onClick={this.handleConfirm}
                            >
                                {confirmation.confirm}
                            </button>
                        </div>
                    </React.Fragment>
                ) : null}
            </dialog>
        );
    }

    render () {
        const {mode, lesson, panelOpen} = this.state;
        const editing = mode === 'edit';
        return (
            <div className={styles.app}>
                <header className={styles.header}>
                    {editing ? (
                        <input
                            aria-label="Lesson title"
                            className={styles.title}
                            value={lesson.title}
                            onChange={this.handleTitleChange}
                        />
                    ) : (
                        <h1 className={styles.title}>{lesson.title}</h1>
                    )}
                    <div
                        aria-label="Mode"
                        className={styles.modes}
                        role="radiogroup"
                    >
                        {Object.entries(MODES).map(([key, {label, description}]) => (
                            <button
                                aria-checked={mode === key}
                                className={styles.mode}
                                key={key}
                                role="radio"
                                title={description}
                                // eslint-disable-next-line react/jsx-no-bind
                                onClick={() => this.handleModeChange(key)}
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                    <span
                        aria-live="polite"
                        className={styles.saveStatusRegion}
                    >
                        {this.renderSaveStatus()}
                    </span>
                    <div className={styles.actions}>
                        <button onClick={this.handleUploadClick}>{'Upload'}</button>
                        <input
                            accept=".sb3,.sb2,.sb"
                            hidden
                            ref={this.fileInput}
                            type="file"
                            onChange={this.handleFileChosen}
                        />
                        <button onClick={this.handleDownload}>{'Download'}</button>
                        <span
                            aria-hidden="true"
                            className={styles.divider}
                        />
                        <button onClick={this.handleResetClick}>{'Reset'}</button>
                    </div>
                </header>
                <div className={styles.body}>
                    <div className={styles.panelRail}>
                        <button
                            aria-controls="lesson-instructions"
                            aria-expanded={panelOpen}
                            className={styles.panelTab}
                            onClick={this.handleTogglePanel}
                        >
                            {'Instructions'}
                        </button>
                    </div>
                    <aside
                        aria-label="Instructions"
                        className={styles.panel}
                        hidden={!panelOpen}
                        id="lesson-instructions"
                    >
                        {editing ? (
                            <InstructionsEditor
                                value={lesson.instructions}
                                onChange={this.handleInstructionsChange}
                            />
                        ) : (
                            <Markdown
                                className={styles.instructions}
                                source={lesson.instructions || '*No instructions yet.*'}
                            />
                        )}
                    </aside>
                    <main className={styles.editor}>
                        <WrappedGui
                            appState={this.editorState}
                            backpackVisible={false}
                            canEditTitle={false}
                            canSave={false}
                            menuBarHidden
                            // The GUI loads its built-in default project, and
                            // handleProjectLoaded then replaces it with the lesson.
                            projectId="0"
                            onProjectLoaded={this.handleProjectLoaded}
                            onVmInit={this.handleVmInit}
                            onWorkspaceInit={this.handleWorkspaceInit}
                            onWorkspaceLoaded={this.handleWorkspaceLoaded}
                        />
                    </main>
                </div>
                {this.renderConfirmation()}
            </div>
        );
    }
}

export default LessonApp;
