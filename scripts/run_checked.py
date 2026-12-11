import subprocess
import sys


def run_checked(command):
    result = subprocess.run(command, stdout=subprocess.PIPE)

    if result.returncode != 0:
        raise SystemExit(
            f"{command[0]} failed with exit code {result.returncode}"
        )

    return result.stdout


def main():
    output = run_checked(sys.argv[1:])
    sys.stdout.buffer.write(output.strip() or b"{}")


if __name__ == "__main__":
    main()
