import { BrowserWindow, dialog, ipcMain } from 'electron'
import { settingsActions } from '../../server/actions/settings.ts'
import type { IpcContext } from './context.ts'

/**
 * v71: the Settings view: the settings and each repo's status, a folder's inspection and the folder picker, saving
 * (on a click: settings.json only, then the changed repos' sources restart) and the prerequisites check.
 */
export function registerSettingsHandlers({ config, sources }: IpcContext): void {
  const actions = settingsActions(config, sources)
  ipcMain.handle('settings:get', () => actions.get())
  ipcMain.handle('settings:inspect', (_, path: unknown) => actions.inspect(path))
  ipcMain.handle('settings:pickDirectory', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const options = { title: 'Add repository', buttonLabel: 'Add', properties: ['openDirectory' as const] }
    const res = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    return res.canceled ? null : (res.filePaths[0] ?? null)
  })
  ipcMain.handle('settings:saveRepo', (_, repo: unknown) => actions.saveRepo(repo))
  ipcMain.handle('settings:removeRepo', (_, id: unknown) => actions.removeRepo(id))
  ipcMain.handle('settings:moveRepo', (_, id: unknown, index: unknown) => actions.moveRepo(id, index))
  ipcMain.handle('settings:saveGeneral', (_, general: unknown) => actions.saveGeneral(general))
  ipcMain.handle('settings:saveCommands', (_, commands: unknown) => actions.saveCommands(commands))
  ipcMain.handle('settings:prerequisites', (_, recheck: unknown) => actions.prerequisites(recheck))
}
