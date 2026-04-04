SHELL := /bin/bash

.PHONY: setup verify dev smoke accept check-spec

setup:
	npm install

check-spec:
	@./scripts/check-spec.sh

verify: check-spec
	npm run verify

dev:
	npm run dev

smoke: check-spec
	npm run smoke

accept: verify smoke
