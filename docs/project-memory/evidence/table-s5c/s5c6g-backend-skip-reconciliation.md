# S5c-6 closure: backend skipped-test reconciliation (507 → 578), from the existing junit logs

Source: the junit files of the S5c backend run (`backend_full.xml`, 19,838 tests) and of the S5c-6 comprehensive run on `1e0e1805` (19,842 tests). No full backend run was repeated (DEC-221 Amendment 16).

## Result

* Total skipped: **507 → 578** (+71).
* Tests added: 4 (the four `TestBuildDiagnosticTimer` tests, all passed); tests removed: 0; failures in either run: 0.
* **Every one of the 71 previously passing tests that became skipped has the same reason: `requires a POSIX sh`** (71 of 71). All 71 are in `tests/test_frontend_entrypoint.py` (the shell script that writes the front end's `config.js`); no other test changed status, and no test went from skipped to passed.

## Cause

`test_frontend_entrypoint.py` is skipped when `shutil.which("sh")` finds no POSIX shell. The S5c run was started from a Git Bash session (`sh` on `PATH`); the S5c-6 regression driver started `pytest` from a PowerShell session, where `sh` is not on `PATH` although Git for Windows provides it. **An environment difference of the launching shell, not a code change**: neither the test file nor `frontend/docker-entrypoint.d/10-powerwave-config.sh` differs from `041aa83`.

## Verification (targeted, no full run)

The same file run with Git's `sh` on `PATH`: **71 passed, 0 skipped, 0 failed** — the 71 tests are the same tests. With the 71 passing, the S5c-6 inventory equals the S5c one plus the four new tests: 19,842 tests, 507 skipped.

## The 71 tests, by test function (parametrised cases counted; all in `tests/test_frontend_entrypoint.py`; the reason of every one is `requires a POSIX sh`)

| Test function | Cases |
|---|---|
| `tests.test_frontend_entrypoint.TestBuildProvenance.test_app_version_is_written_verbatim_into_config_js` | 1 |
| `tests.test_frontend_entrypoint.TestBuildProvenance.test_environment_is_written_into_config_js` | 1 |
| `tests.test_frontend_entrypoint.TestBuildProvenance.test_missing_app_version_falls_back_to_local_not_a_fabricated_hash` | 1 |
| `tests.test_frontend_entrypoint.TestBuildProvenance.test_written_config_includes_the_build_provenance_fields` | 1 |
| `tests.test_frontend_entrypoint.TestDevelopmentFallback.test_development_respects_an_explicit_url` | 1 |
| `tests.test_frontend_entrypoint.TestDevelopmentFallback.test_development_without_url_uses_fallback` | 1 |
| `tests.test_frontend_entrypoint.TestDevelopmentFallback.test_no_environment_and_no_url_uses_fallback` | 1 |
| `tests.test_frontend_entrypoint.TestNominalFrequencyOverrideFlag.test_an_explicit_affirmative_in_development_emits_the_flag[ Yes ]` | 1 |
| `tests.test_frontend_entrypoint.TestNominalFrequencyOverrideFlag.test_an_explicit_affirmative_in_development_emits_the_flag[1]` | 1 |
| `tests.test_frontend_entrypoint.TestNominalFrequencyOverrideFlag.test_an_explicit_affirmative_in_development_emits_the_flag[TRUE]` | 1 |
| `tests.test_frontend_entrypoint.TestNominalFrequencyOverrideFlag.test_an_explicit_affirmative_in_development_emits_the_flag[true]` | 1 |
| `tests.test_frontend_entrypoint.TestNominalFrequencyOverrideFlag.test_an_explicit_affirmative_in_development_emits_the_flag[yes]` | 1 |
| `tests.test_frontend_entrypoint.TestNominalFrequencyOverrideFlag.test_any_other_environment_that_carries_it_refuses_to_start[production]` | 1 |
| `tests.test_frontend_entrypoint.TestNominalFrequencyOverrideFlag.test_any_other_environment_that_carries_it_refuses_to_start[staging]` | 1 |
| `tests.test_frontend_entrypoint.TestNominalFrequencyOverrideFlag.test_any_other_environment_that_carries_it_refuses_to_start[test]` | 1 |
| `tests.test_frontend_entrypoint.TestNominalFrequencyOverrideFlag.test_anything_but_an_explicit_affirmative_emits_no_flag[0]` | 1 |
| `tests.test_frontend_entrypoint.TestNominalFrequencyOverrideFlag.test_anything_but_an_explicit_affirmative_emits_no_flag[2]` | 1 |
| `tests.test_frontend_entrypoint.TestNominalFrequencyOverrideFlag.test_anything_but_an_explicit_affirmative_emits_no_flag[]` | 1 |
| `tests.test_frontend_entrypoint.TestNominalFrequencyOverrideFlag.test_anything_but_an_explicit_affirmative_emits_no_flag[enabled]` | 1 |
| `tests.test_frontend_entrypoint.TestNominalFrequencyOverrideFlag.test_anything_but_an_explicit_affirmative_emits_no_flag[false]` | 1 |
| `tests.test_frontend_entrypoint.TestNominalFrequencyOverrideFlag.test_anything_but_an_explicit_affirmative_emits_no_flag[no]` | 1 |
| `tests.test_frontend_entrypoint.TestNominalFrequencyOverrideFlag.test_anything_but_an_explicit_affirmative_emits_no_flag[off]` | 1 |
| `tests.test_frontend_entrypoint.TestNominalFrequencyOverrideFlag.test_anything_but_an_explicit_affirmative_emits_no_flag[on]` | 1 |
| `tests.test_frontend_entrypoint.TestNominalFrequencyOverrideFlag.test_anything_but_an_explicit_affirmative_emits_no_flag[y]` | 1 |
| `tests.test_frontend_entrypoint.TestNominalFrequencyOverrideFlag.test_no_variable_emits_no_flag` | 1 |
| `tests.test_frontend_entrypoint.TestNominalFrequencyOverrideFlag.test_production_without_the_variable_is_unchanged` | 1 |
| `tests.test_frontend_entrypoint.TestNominalFrequencyOverrideFlag.test_the_default_environment_is_development_so_the_variable_opens_it` | 1 |
| `tests.test_frontend_entrypoint.TestNominalFrequencyOverrideFlag.test_the_generated_file_is_valid_javascript_with_the_flag_a_strict_boolean` | 1 |
| `tests.test_frontend_entrypoint.TestProductionFailsFast.test_failure_does_not_leak_a_localhost_url` | 1 |
| `tests.test_frontend_entrypoint.TestProductionFailsFast.test_failure_does_not_write_a_config_file` | 1 |
| `tests.test_frontend_entrypoint.TestProductionFailsFast.test_production_without_a_usable_url_fails[empty]` | 1 |
| `tests.test_frontend_entrypoint.TestProductionFailsFast.test_production_without_a_usable_url_fails[tab]` | 1 |
| `tests.test_frontend_entrypoint.TestProductionFailsFast.test_production_without_a_usable_url_fails[unset]` | 1 |
| `tests.test_frontend_entrypoint.TestProductionFailsFast.test_production_without_a_usable_url_fails[whitespace]` | 1 |
| `tests.test_frontend_entrypoint.TestProductionSucceedsWhenConfigured.test_no_production_hostname_is_baked_into_the_script` | 1 |
| `tests.test_frontend_entrypoint.TestProductionSucceedsWhenConfigured.test_production_with_url_writes_that_url` | 1 |
| `tests.test_frontend_entrypoint.TestProductionSucceedsWhenConfigured.test_written_config_defines_the_expected_global` | 1 |
| `tests.test_frontend_entrypoint.TestRmsDisplayReleaseFlag.test_approved_production_emits_it` | 1 |
| `tests.test_frontend_entrypoint.TestRmsDisplayReleaseFlag.test_both_flags_are_one_object_and_the_file_stays_valid` | 1 |
| `tests.test_frontend_entrypoint.TestRmsDisplayReleaseFlag.test_production_without_approval_emits_no_flag_and_is_otherwise_unchanged` | 1 |
| `tests.test_frontend_entrypoint.TestRmsDisplayReleaseFlag.test_the_default_development_container_releases_it` | 1 |
| `tests.test_frontend_entrypoint.TestRmsDisplayReleaseFlag.test_the_flag_follows_the_backend_release_policy_exactly[ production -1]` | 1 |
| `tests.test_frontend_entrypoint.TestRmsDisplayReleaseFlag.test_the_flag_follows_the_backend_release_policy_exactly[ production -None]` | 1 |
| `tests.test_frontend_entrypoint.TestRmsDisplayReleaseFlag.test_the_flag_follows_the_backend_release_policy_exactly[-1]` | 1 |
| `tests.test_frontend_entrypoint.TestRmsDisplayReleaseFlag.test_the_flag_follows_the_backend_release_policy_exactly[-None]` | 1 |
| `tests.test_frontend_entrypoint.TestRmsDisplayReleaseFlag.test_the_flag_follows_the_backend_release_policy_exactly[DEV-1]` | 1 |
| `tests.test_frontend_entrypoint.TestRmsDisplayReleaseFlag.test_the_flag_follows_the_backend_release_policy_exactly[DEV-None]` | 1 |
| `tests.test_frontend_entrypoint.TestRmsDisplayReleaseFlag.test_the_flag_follows_the_backend_release_policy_exactly[Production-1]` | 1 |
| `tests.test_frontend_entrypoint.TestRmsDisplayReleaseFlag.test_the_flag_follows_the_backend_release_policy_exactly[Production-None]` | 1 |
| `tests.test_frontend_entrypoint.TestRmsDisplayReleaseFlag.test_the_flag_follows_the_backend_release_policy_exactly[development-0]` | 1 |
| `tests.test_frontend_entrypoint.TestRmsDisplayReleaseFlag.test_the_flag_follows_the_backend_release_policy_exactly[development-1]` | 1 |
| `tests.test_frontend_entrypoint.TestRmsDisplayReleaseFlag.test_the_flag_follows_the_backend_release_policy_exactly[development-None]` | 1 |
| `tests.test_frontend_entrypoint.TestRmsDisplayReleaseFlag.test_the_flag_follows_the_backend_release_policy_exactly[development-enabled]` | 1 |
| `tests.test_frontend_entrypoint.TestRmsDisplayReleaseFlag.test_the_flag_follows_the_backend_release_policy_exactly[production- Yes ]` | 1 |
| `tests.test_frontend_entrypoint.TestRmsDisplayReleaseFlag.test_the_flag_follows_the_backend_release_policy_exactly[production-0]` | 1 |
| `tests.test_frontend_entrypoint.TestRmsDisplayReleaseFlag.test_the_flag_follows_the_backend_release_policy_exactly[production-1]` | 1 |
| `tests.test_frontend_entrypoint.TestRmsDisplayReleaseFlag.test_the_flag_follows_the_backend_release_policy_exactly[production-2]` | 1 |
| `tests.test_frontend_entrypoint.TestRmsDisplayReleaseFlag.test_the_flag_follows_the_backend_release_policy_exactly[production-None]` | 1 |
| `tests.test_frontend_entrypoint.TestRmsDisplayReleaseFlag.test_the_flag_follows_the_backend_release_policy_exactly[production-TRUE]` | 1 |
| `tests.test_frontend_entrypoint.TestRmsDisplayReleaseFlag.test_the_flag_follows_the_backend_release_policy_exactly[production-]` | 1 |
| `tests.test_frontend_entrypoint.TestRmsDisplayReleaseFlag.test_the_flag_follows_the_backend_release_policy_exactly[production-enabled]` | 1 |
| `tests.test_frontend_entrypoint.TestRmsDisplayReleaseFlag.test_the_flag_follows_the_backend_release_policy_exactly[production-false]` | 1 |
| `tests.test_frontend_entrypoint.TestRmsDisplayReleaseFlag.test_the_flag_follows_the_backend_release_policy_exactly[production-no]` | 1 |
| `tests.test_frontend_entrypoint.TestRmsDisplayReleaseFlag.test_the_flag_follows_the_backend_release_policy_exactly[production-off]` | 1 |
| `tests.test_frontend_entrypoint.TestRmsDisplayReleaseFlag.test_the_flag_follows_the_backend_release_policy_exactly[production-true]` | 1 |
| `tests.test_frontend_entrypoint.TestRmsDisplayReleaseFlag.test_the_flag_follows_the_backend_release_policy_exactly[production-yes]` | 1 |
| `tests.test_frontend_entrypoint.TestRmsDisplayReleaseFlag.test_the_flag_follows_the_backend_release_policy_exactly[staging-1]` | 1 |
| `tests.test_frontend_entrypoint.TestRmsDisplayReleaseFlag.test_the_flag_follows_the_backend_release_policy_exactly[staging-None]` | 1 |
| `tests.test_frontend_entrypoint.TestRmsDisplayReleaseFlag.test_the_flag_follows_the_backend_release_policy_exactly[test-1]` | 1 |
| `tests.test_frontend_entrypoint.TestRmsDisplayReleaseFlag.test_the_flag_follows_the_backend_release_policy_exactly[test-None]` | 1 |
| `tests.test_frontend_entrypoint.test_script_exists_and_is_the_one_the_dockerfile_copies` | 1 |

The other 507 skips are unchanged by reason and count: owner-supplied data that is not committed (relay sample PDFs 153, BEN reference files 64 + 49 + 28), data-dependent parametrised cases (85 'fewer than two participants', 43 and 34 'Apply is refused', 11 'not one authoritative group') and similar, exactly as in the S5c run.
