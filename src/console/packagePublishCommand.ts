import fs from 'node:fs';
import path from 'node:path';
import Command from '@ostro/console/command';
import ServiceProvider from '@ostro/support/serviceProvider';

/**
 * Class PackagePublishCommand — publishes package config, migrations, and assets.
 * Usage:
 *   npx ts-node assistant package:publish --provider="PermissionServiceProvider"
 *   npx ts-node assistant package:publish --tag="permission-config" --force
 */
class PackagePublishCommand extends Command {
    [key: string]: any;

    public get $signature(): string {
        return 'package:publish';
    }

    public get $description(): string {
        return 'Publish any publishable assets from installed packages';
    }

    public get $options(): any[] {
        return [
            this.createOption('--provider <provider>', 'The service provider that has assets you want to publish'),
            this.createOption('--tag <tag>', 'The tag that has assets you want to publish'),
            this.createOption('--force', 'Overwrite any existing files'),
            this.createOption('--all', 'Publish assets for all service providers without prompt'),
        ];
    }

    constructor($file?: any) {
        super();
        this.$file = $file;
    }

    public async handle(): Promise<void> {
        const provider = this.option('provider') || undefined;
        const tag = this.option('tag') || undefined;
        const force = Boolean(this.option('force'));
        const all = Boolean(this.option('all'));

        if (!provider && !tag && !all) {
            const providers = ServiceProvider.publishableProviders();
            const groups = ServiceProvider.publishableGroups();
            if (!providers.length && !groups.length) {
                this.info('No publishable resources registered.');
                return;
            }
            this.info('Available publishable providers: ' + (providers.join(', ') || 'none'));
            this.info('Available publishable tags: ' + (groups.join(', ') || 'none'));
            this.info('Run with --provider="<Name>", --tag="<tag>", or --all.');
            return;
        }

        const paths = ServiceProvider.pathsToPublish(provider, tag);
        const entries = Object.entries(paths);
        if (!entries.length) {
            this.info('No publishable resources for the given provider/tag.');
            return;
        }

        for (const [from, to] of entries) {
            this.publishItem(from, to, force);
        }

        this.info('Publishing complete.');
    }

    protected publishItem(from: string, to: string, force: boolean): void {
        if (!fs.existsSync(from)) {
            this.error(`Unable to locate publishable resource: [${from}]`);
            return;
        }

        if (fs.existsSync(to) && !force) {
            this.info(`File [${to}] already exists. Use --force to overwrite.`);
            return;
        }

        const stat = fs.statSync(from);
        if (stat.isDirectory()) {
            fs.mkdirSync(to, { recursive: true });
            fs.cpSync(from, to, { recursive: true, force });
            this.info(`Copied Directory [${from}] To [${to}]`);
            return;
        }

        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.copyFileSync(from, to);
        this.info(`Copied File [${from}] To [${to}]`);
    }
}

export default PackagePublishCommand;
