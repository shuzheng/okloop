#!/usr/bin/env node
'use strict'
process.umask(0o077)
require('../src/cli')
