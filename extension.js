const vscode = require('vscode');
const { spawn } = require('child_process');
const net = require('net');

function activate(context) {
    context.subscriptions.push(
        vscode.tasks.registerTaskProvider('VccShellTask', {
        provideTasks() {
            return [];
        },
        resolveTask(task) {
            const definition = task.definition;
            const execution = new vscode.ShellExecution(definition.command, definition.args);
            const resolved = new vscode.Task(
                task.definition,
                vscode.TaskScope.Workspace,
                task.name,
                'vcc',
                execution
            );
            resolved.group = vscode.TaskGroup.Build;
            return resolved;
        }
        })
    );

    context.subscriptions.push(
        vscode.debug.registerDebugAdapterDescriptorFactory('vcc', {
            createDebugAdapterDescriptor(session) {
                const config = session.configuration;

                if (config.request === 'attach') {
                    return new vscode.DebugAdapterServer(
                        config.port || 6666,
                        config.host || '127.0.0.1'
                    );
                }

                // Launch: spawn the VM, wait for port, then connect
                const exe = vscode.workspace.getConfiguration('vcc').get('path');
                const port = config.port || 6666;
                const host = config.host || '127.0.0.1';
                const args = ['-z'];

                if (config.program) args.push(config.program);
                if (config.args) args.push(...config.args);

                const child = spawn(exe, args, {
                    cwd: vscode.workspace.workspaceFolder,
                    stdio: 'ignore'
                });

                // Kill the child when THIS session terminates:
                const sub = vscode.debug.onDidTerminateDebugSession((terminated) => {
                    if (terminated === session) {
                        child.kill();
                        sub.dispose();
                    }
                });

                // Poll until the port is accepting connections
                return waitForPort(host, port, 10, 300).then(() => {
                    return new vscode.DebugAdapterServer(port);
                });
            }
        })
    );
/*
    vscode.debug.registerDebugAdapterTrackerFactory('vcc', {
        createDebugAdapterTracker(session) {
            return {
                onWillStartSession: () => console.log(`[DAP] session started`),
                onWillReceiveMessage: (msg) => console.log(`[DAP] <<< ${JSON.stringify(msg)}`),
                onDidSendMessage: (msg) => console.log(`[DAP] >>> ${JSON.stringify(msg)}`),
                onWillStopSession: () => console.log(`[DAP] session stopped`),
                onError: (err) => console.log(`[DAP] error: ${err}`)
            };
        }
    });	
*/	
}

function waitForPort(host, port, retries, delayMs) {
    return new Promise((resolve, reject) => {
        let attempts = 0;
        function tryConnect() {
            const sock = net.connect(port, host);
            sock.on('connect', () => {
                sock.destroy();
                resolve();
            });
            sock.on('error', () => {
                sock.destroy();
                attempts++;
                if (attempts >= retries) {
                    reject(new Error(`Could not connect to ${host} port ${port} after ${retries} attempts`));
                } else {
                    setTimeout(tryConnect, delayMs);
                }
            });
        }
        tryConnect();
    });
}

function deactivate() {}

module.exports = { activate, deactivate };   