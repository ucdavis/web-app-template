# Azure deployment

GitHub Actions is the primary deployment path. Follow [Azure deployment setup](../../README.customization.md#5-azure-deployment-setup) for the one-time OIDC bootstrap and GitHub Environment configuration.

1. Run **Configure Azure** for infrastructure or runtime setting changes.
2. Run **CI/CD** for a package deployment. Pushes to `main` deploy to test. Manual runs can select test or prod. Both environments run **Accessibility** in a Docker sandbox before publishing. Axe violations warn in test and stop production. A sandbox, browser, scan, or scripted interaction failure stops either deployment. [Accessibility check outcomes](../../README.md#accessibility-checks)
3. Check application health and verify sign-in at the deployed hostname. For test deployments with public journeys, also check the deployed accessibility smoke result.

## Direct shell deployments

The local `deploy_test.sh` and `deploy_prod.sh` scripts apply runtime settings and deploy outside GitHub Actions. When building locally, run the full accessibility suite against a sandbox built from the same checkout. Use the default enforcement mode for production or `A11Y_REPORT_ONLY=true` to reproduce the test deployment check. With `BUILD_APP=false`, verify that the results correspond to the ZIP at `PACKAGE_PATH`, for example by matching its SHA-256 digest to the one recorded for the tested build. [Run the accessibility suite](../../README.md#accessibility-checks)

After deploying, verify `/health` and sign-in at the deployed hostname. For a test deployment with public journeys, run the following smoke test from the repository root. Signed-in-only apps exercise their authenticated journeys in the sandbox suite. [Customize the accessibility journeys](../../README.customization.md#customize-the-accessibility-journeys)

```bash
A11Y_REPORT_ONLY=true A11Y_BASE_URL="https://<test-app-hostname>" npm run test:a11y -- --grep @public --pass-with-no-tests
```

## Production SQL connectivity

Fresh production provisioning does not establish an application network access path to SQL. The template creates SQL with public network access enabled, but its broad Azure-services firewall rule is enabled only in test. It does not create private endpoints or App Service VNet integration.

Before the first production package deployment, configure a suitable SQL firewall rule for the App Service's outbound addresses, or configure private connectivity with routing and DNS. If using firewall rules, account for the outbound addresses that may change with the hosting plan. See [App Service outbound addresses](https://learn.microsoft.com/azure/app-service/overview-inbound-outbound-ips) and [Azure SQL firewall rules](https://learn.microsoft.com/azure/azure-sql/database/firewall-configure).

The application applies EF migrations during startup and `/health` checks SQL connectivity. Confirm `/health` returns 200 after startup; a successful infrastructure deployment alone does not prove database access. Then verify sign-in separately.

The broader documentation rewrite is tracked in [issue #39](https://github.com/ucdavis/web-app-template/issues/39).
