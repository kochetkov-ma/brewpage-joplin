import { nodeHttp, normalizeNamespace, noteFilename, prepareMarkdown, type Publication, publishMarkdown } from './api.ts';
import manifest from './manifest.json' with { type: 'json' };

// Only the calls used here; Joplin provides the global object.
declare const joplin: {
  plugins: { register(script: { onStart(): Promise<void> }): Promise<void> };
  settings: {
    registerSection(name: string, section: { label: string; iconName: string; description: string }): Promise<void>;
    registerSettings(settings: Record<string, object>): Promise<void>;
    value(key: string): Promise<unknown>;
    setValue(key: string, value: unknown): Promise<void>;
  };
  commands: {
    register(command: { name: string; label: string; iconName: string; enabledCondition: string; execute(): Promise<void> }): Promise<void>;
  };
  workspace: {
    selectedNote(): Promise<{ id: string; title: string; body: string; markup_language: number } | null>;
  };
  clipboard: { writeText(text: string): Promise<void> };
  views: {
    menuItems: { create(id: string, commandName: string, location: string): Promise<void> };
    dialogs: { showToast(toast: { message: string; type: string; duration: number }): Promise<void> };
  };
};

const COMMAND = 'brewpagePublishNote';
const SECTION = 'brewpage';
const HTML_NOTE = 2;
const TYPE_STRING = 2;
const TYPE_OBJECT = 5;
const http = nodeHttp();
let working = false;

function toast(message: string, type: 'info' | 'success' | 'error'): Promise<void> {
  return joplin.views.dialogs.showToast({ message, type, duration: type === 'info' ? 3000 : 10000 });
}

async function publishSelectedNote(): Promise<void> {
  const note = await joplin.workspace.selectedNote();
  if (!note) throw new Error('select one note first.');
  if (note.markup_language === HTML_NOTE) throw new Error('this note is saved as HTML. Convert it to Markdown first.');
  const content = prepareMarkdown(note.title, note.body);
  if (!content) throw new Error('nothing to publish, the note has no text.');
  const namespace = normalizeNamespace(String(await joplin.settings.value('namespace')));
  if (!namespace) throw new Error('the namespace in the settings may hold only letters, digits and hyphens, up to 32.');

  await toast('Publishing to BrewPage...', 'info');
  const ownerToken = String(await joplin.settings.value('ownerToken')).trim();
  const publications = (await joplin.settings.value('publications')) as Record<string, Publication>;
  const existing = publications[note.id];
  const input = { content, filename: noteFilename(note.title), namespace, ownerToken, clientVersion: manifest.version, existing };
  const { ownerToken: newToken, ...page } = await publishMarkdown(input, http);
  if (!ownerToken && newToken) await joplin.settings.setValue('ownerToken', newToken);
  await joplin.settings.setValue('publications', { ...publications, [note.id]: page });
  await joplin.clipboard.writeText(page.link);
  await toast(`${existing?.id === page.id ? 'Updated' : 'Published'}, link copied: ${page.link}`, 'success');
}

// One at a time: a second click during the first publish would create a second page.
async function execute(): Promise<void> {
  if (working) return;
  working = true;
  try {
    await publishSelectedNote();
  } catch (error) {
    await toast(`BrewPage: ${error instanceof Error ? error.message : String(error)}`, 'error');
  } finally {
    working = false;
  }
}

void joplin.plugins.register({
  async onStart() {
    await joplin.settings.registerSection(SECTION, {
      label: 'BrewPage',
      iconName: 'fas fa-share-alt',
      description: 'Images and attachments are not uploaded. Pages expire.',
    });
    await joplin.settings.registerSettings({
      namespace: {
        section: SECTION,
        type: TYPE_STRING,
        value: 'my',
        public: true,
        label: 'Namespace',
        description: '"my" keeps pages unlisted: only people with the link can open them. "public" lists them in the gallery and search engines.',
      },
      ownerToken: {
        section: SECTION,
        type: TYPE_STRING,
        value: '',
        public: true,
        secure: true,
        label: 'Owner token',
        description: 'Saved after the first publish. It lets you update and delete your pages; keep it private.',
      },
      publications: { type: TYPE_OBJECT, value: {}, public: false, label: 'Published notes' },
    });
    await joplin.commands.register({
      name: COMMAND,
      label: 'Publish note to BrewPage',
      iconName: 'fas fa-share-alt',
      enabledCondition: 'oneNoteSelected',
      execute,
    });
    await joplin.views.menuItems.create('brewpageNoteMenu', COMMAND, 'note');
    await joplin.views.menuItems.create('brewpageNoteListMenu', COMMAND, 'noteListContextMenu');
  },
});
