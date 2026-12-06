# amcfrontend

## Runtime and toolchain

Use Node.js 26.14.0 LTS and pnpm 12.26.0. Angular is aligned at 22.3.2,
Angular CLI/build tooling at 22.3.0, and Nx at 24.1.1.
TypeScript stays at 6.0.3 because Angular 22 does not support TypeScript 7.
Install pnpm with `npm install --global pnpm@12.26.0`; Node 26 does not bundle Corepack.

## Dependency security checks

Run `pnpm audit` after dependency updates and commit both `package.json` and
`pnpm-lock.yaml`. Validate updates with `pnpm build` and `pnpm test --runInBand`.
The production (`pnpm docker`) and test (`pnpm docker:dev`) image builds also
scan all three images with Trivy and stop if any CRITICAL vulnerability is
found. Trivy must be installed locally.

The Nx-scoped overrides in `pnpm-workspace.yaml` replace vulnerable exact pins with fixed
versions in the same major release. The version-scoped glob and minimatch
overrides apply security fixes that are only available in newer major releases;
older callback-based glob/minimatch APIs are deliberately left untouched.
Validate these overrides with builds and tests, and remove them when upstream
callers declare safe versions themselves.

The homepage entry and email editors use Jodit instead of Quill because
[the Quill HTML export advisory](https://github.com/advisories/GHSA-v3m3-f69x-jf25)
has no published fix. Both editors still exchange HTML with the API;
DOMPurify sanitizes HTML passed into and emitted by the editor.

This project was generated with [Angular CLI](https://github.com/angular/angular-cli) version 15.2.0.

## Development server

Run `ng serve` for a dev server. Navigate to `http://localhost:4200/`. The application will automatically reload if you change any of the source files.

## Code scaffolding

Run `ng generate component component-name` to generate a new component. You can also use `ng generate directive|pipe|service|class|guard|interface|enum|module`.

ng g c xyz --skip-tests -s [--flat]Build

Run `pnpm exec nx build amc-frontend --configuration=production` for a production build.
`pnpm build` retains the development configuration. Build artifacts are stored in `dist/`.

## Running unit tests

Run `pnpm test --runInBand` to execute Jest through the Nx inferred test target.

## Running end-to-end tests

Run `ng e2e` to execute the end-to-end tests via a platform of your choice. To use this command, you need to first add a package that implements end-to-end testing capabilities.

## Further help

To get more help on the Angular CLI use `ng help` or go check out the [Angular CLI Overview and Command Reference](https://angular.io/cli) page.
