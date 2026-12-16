import subprocess


def run_checked(command):
    result = subprocess.run(command, stdout=subprocess.PIPE)

    if result.returncode != 0:
        raise SystemExit(
            f"{command[0]} failed with exit code {result.returncode}"
        )

    return result.stdout
