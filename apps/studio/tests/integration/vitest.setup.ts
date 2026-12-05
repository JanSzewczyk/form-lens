import "../../.storybook/preview";
import { reportFakerSeedOnFailure, seedFaker } from "../faker-seed";

// The preview draws its own seed; the stories' data, built when their modules load after this file, takes the run's.
seedFaker();
reportFakerSeedOnFailure();
