import type {
  CreateLocalConidiaProfileArgs,
  CreateLocalConidiaProfileResult,
  FindConidiaProfileProjectsByPathArgs,
  FindConidiaProfileProjectsByPathResult,
  ConidiaProfileListResult,
  SwitchConidiaProfileArgs,
  SwitchConidiaProfileResult,
  TransferConidiaProfileProjectArgs,
  TransferConidiaProfileProjectResult
} from '../../../shared/conidia-profiles/conidia-profiles'

export type ConidiaProfileApi = {
  list: () => Promise<ConidiaProfileListResult>
  createLocal: (args?: CreateLocalConidiaProfileArgs) => Promise<CreateLocalConidiaProfileResult>
  switchProfile: (args: SwitchConidiaProfileArgs) => Promise<SwitchConidiaProfileResult>
  transferProject: (
    args: TransferConidiaProfileProjectArgs
  ) => Promise<TransferConidiaProfileProjectResult>
  findProjectProfiles: (
    args: FindConidiaProfileProjectsByPathArgs
  ) => Promise<FindConidiaProfileProjectsByPathResult>
}
