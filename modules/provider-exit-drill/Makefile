# One command runs everything. No cloud project, no credentials, no network.
#
#   make verify
#
# Synthetic data only. No real firm, provider account, contract or system appears here.

NODE ?= node
NPX  ?= npx
PY   ?= python3

TESTS = tests/sim.test.ts tests/gate.test.ts tests/controls.test.ts \
        tests/mutation.test.ts tests/oracle.test.ts tests/register.test.ts tests/cli.test.ts

.PHONY: help verify test typecheck report determinism secret-scan clean

help:
	@echo "verify        run everything (no cloud project, no credentials, no network)"
	@echo "test          harness, gate, negative controls, mutations, oracle, register, cli exit codes"
	@echo "typecheck     strict TypeScript check (needs: npm install)"
	@echo "report        run every scenario -> results/"
	@echo "determinism   run the report twice and require byte-identical output"
	@echo "secret-scan   credential and account-number scan"
	@echo "clean         remove generated results"

verify: typecheck test report determinism secret-scan
	@echo ""
	@echo "verify: PASS"

test:
	@echo "== harness, gate, controls, mutations, oracle, register, cli =="
	$(NODE) --test $(TESTS)

typecheck:
	@echo "== strict type check =="
	@if [ -d node_modules/typescript ]; then \
		$(NPX) tsc --noEmit -p tsconfig.json && echo "typecheck: PASS"; \
	else \
		echo "typecheck: SKIPPED (run 'npm install' to enable)"; \
	fi

report:
	@echo "== scenarios, baselines, oracle, mutations, register =="
	@$(NODE) scripts/report.ts

determinism:
	@echo "== determinism: report twice, compare bytes =="
	@rm -rf .determinism-a && cp -R results .determinism-a
	@$(NODE) scripts/report.ts > /dev/null
	@diff -r -q results .determinism-a > /dev/null \
		&& echo "determinism: PASS (every file in results/ byte-identical)" \
		|| (rm -rf .determinism-a; echo "determinism: FAIL"; exit 1)
	@rm -rf .determinism-a

secret-scan:
	@echo "== secret scan =="
	@$(PY) scripts/secret-scan.py

clean:
	rm -rf results/*.json results/*.md results/*.csv
