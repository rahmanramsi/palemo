package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"text/tabwriter"
	"time"

	"github.com/palemo/palemo/api/internal/loadtest/budget"
	"github.com/palemo/palemo/api/internal/loadtest/plans"
	"github.com/palemo/palemo/api/internal/loadtest/stack"
)

const usage = `usage: loadtest <command> [flags]

  env up | env down   start or remove the load database container
  data                fill the load database with synthetic data
  budgets             check query plans, blocks and response sizes on that data
  run                 run one scenario against a local API
  report              print the summary of a finished run
`

var (
	errOverBudget = errors.New("over budget")
	errUsage      = errors.New(strings.TrimSpace(usage))
)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	err := run(ctx, os.Args[1:])
	stop()
	if err != nil {
		fmt.Fprintln(os.Stderr, "loadtest:", err)
		os.Exit(1)
	}
}

func run(ctx context.Context, args []string) error {
	if os.Getenv("APP_ENV") == "production" {
		return errors.New("refusing to run with APP_ENV=production")
	}
	if len(args) == 0 {
		return errUsage
	}
	switch args[0] {
	case "env":
		return environment(ctx, args[1:])
	case "data":
		return fill(ctx, args[1:])
	case "budgets":
		return budgets(ctx, args[1:])
	case "run":
		return scenarioRun(ctx, args[1:])
	case "report":
		return showReport(args[1:])
	}
	return errUsage
}

func environment(ctx context.Context, args []string) error {
	switch strings.Join(args, " ") {
	case "up":
		p, err := stack.Up(ctx, ".")
		if err != nil {
			return err
		}
		fmt.Println(stack.Container, p.Address())
		return nil
	case "down":
		return stack.Down(ctx)
	}
	return errUsage
}

func fill(ctx context.Context, args []string) error {
	f := flag.NewFlagSet("data", flag.ContinueOnError)
	small := f.Bool("small", false, "a few rows instead of the target size")
	if err := f.Parse(args); err != nil {
		return err
	}
	p, err := stack.Up(ctx, ".")
	if err != nil {
		return err
	}
	started := time.Now()
	d, err := p.Fill(ctx, ".", started, *small)
	if err != nil {
		return err
	}
	fmt.Printf("%d users, %d divisions, %d tasks, %d documents in %s\n", len(d.Users), len(d.Divisions), len(d.Tasks), len(d.Documents),
		time.Since(started).Round(time.Second))
	return nil
}

func budgets(ctx context.Context, args []string) (err error) {
	f := flag.NewFlagSet("budgets", flag.ContinueOnError)
	keep := f.Bool("keep", false, "keep the database container and its data")
	verbose := f.Bool("v", false, "print every operation")
	explain := f.String("explain", "", "check one operation and print its query plans")
	if err := f.Parse(args); err != nil {
		return err
	}
	limits, err := budget.Load()
	if err != nil {
		return err
	}
	_, findErr := stack.Find(ctx)
	p, err := stack.Up(ctx, ".")
	if err != nil {
		return err
	}
	if !*keep && errors.Is(findErr, stack.ErrNotRunning) {
		defer func() { err = errors.Join(err, stack.Down(context.WithoutCancel(ctx))) }()
	}
	data, err := p.Filled(ctx)
	if errors.Is(err, stack.ErrNoData) {
		data, err = p.Fill(ctx, ".", time.Now(), false)
	}
	if err != nil {
		return err
	}
	const database = stack.Database + "_budgets"
	if err := p.Clone(ctx, database, data, 1); err != nil {
		return err
	}
	defer func() { err = errors.Join(err, p.Drop(context.WithoutCancel(ctx), database)) }()
	target := plans.Target{URL: p.AppURL(database), Data: data, Limits: limits, Only: *explain}
	times, err := target.Times(ctx)
	if err != nil {
		return err
	}
	if err := p.Superuser(ctx, database, plans.Settings(database)...); err != nil {
		return err
	}
	results, err := target.Check(ctx)
	if err != nil {
		return err
	}
	for i := range results {
		results[i].Took = times[results[i].Key]
	}
	if *explain != "" {
		for _, r := range results {
			for _, plan := range r.Plans {
				fmt.Println(plan)
			}
		}
	}
	return print(results, *verbose)
}

func print(results []plans.Result, verbose bool) error {
	w := tabwriter.NewWriter(os.Stdout, 0, 0, 2, ' ', 0)
	over := 0
	for _, r := range results {
		if verbose {
			fmt.Fprintf(w, "%s\t%d queries\t%d blocks\t%d kB\t%s\n", r.Key, r.Queries, r.Blocks, r.Bytes>>10, r.Took.Round(time.Millisecond))
		}
		over += min(1, len(r.Problems))
	}
	if err := w.Flush(); err != nil {
		return err
	}
	for _, r := range results {
		for _, problem := range r.Problems {
			fmt.Printf("%s: %s\n", r.Key, problem)
		}
	}
	fmt.Printf("%d operations checked, %d over budget\n", len(results), over)
	if over > 0 {
		return errOverBudget
	}
	return nil
}
